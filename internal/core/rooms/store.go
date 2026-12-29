package rooms

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

var (
	ErrRoomNotFound      = errors.New("không tìm thấy phòng")
	ErrRoomFull          = errors.New("phòng đã đủ người chơi")
	ErrNotInRoom         = errors.New("bạn không ở trong phòng này")
	ErrNotHost           = errors.New("chỉ chủ phòng mới có thể thực hiện thao tác này")
	ErrNotEnoughPlayers  = errors.New("cần ít nhất 2 người chơi để bắt đầu")
	ErrVersionConflict   = errors.New("trạng thái phòng đã được cập nhật, đang đồng bộ lại")
	ErrInvalidGame       = errors.New("mã trò chơi không hợp lệ")
	ErrInvalidBet        = errors.New("mức cược không hợp lệ")
	ErrInvalidRPS        = errors.New("lựa chọn phải là Đấm, Lá hoặc Kéo")
	ErrInvalidPhase      = errors.New("trạng thái phòng không hợp lệ cho thao tác này")
)

const (
	StatusWaiting     = "waiting"
	StatusPlaying     = "playing"
	PhaseWaiting      = "waiting"
	PhaseSetup        = "setup"
	PhasePlaying      = "playing"
	PhaseFinished     = "finished"
	DefaultMaxPlayers = 2
	MinPlayers        = 2
	MaxPlayersLimit   = 4
	roomTTL           = 2 * time.Hour
)

type Room struct {
	Code          string          `json:"code"`
	GameID        string          `json:"gameId"`
	MaxPlayers    int             `json:"maxPlayers"`
	PlayerCount   int             `json:"playerCount"`
	Players       []string        `json:"players"`
	Status        string          `json:"status"`
	Phase         string          `json:"phase"`
	Bet           int64           `json:"bet"`
	Ready         []bool          `json:"ready"`
	RPS           []string        `json:"rps"`
	RPSResult     string          `json:"rpsResult,omitempty"`
	FirstSeat     int             `json:"firstSeat"`
	LastLoserSeat int             `json:"lastLoserSeat"`
	WinnerSeat    int             `json:"winnerSeat"`
	RoundNum      int             `json:"roundNum"`
	State         json.RawMessage `json:"state,omitempty"`
	Version       int64           `json:"version"`
	UpdatedBy     string          `json:"updatedBy,omitempty"`
	CreatedAt     time.Time       `json:"createdAt"`
	UpdatedAt     time.Time       `json:"updatedAt"`
}

type Store struct {
	mu     sync.RWMutex
	rooms  map[string]*Room
	wallet wallet.Store
	txs    wallet.TxStore
}

func NewStore(w ...wallet.Store) *Store {
	var ws wallet.Store
	if len(w) > 0 {
		ws = w[0]
	}
	return &Store{
		rooms:  make(map[string]*Room),
		wallet: ws,
	}
}

func NewStoreWithWallet(w wallet.Store, txs wallet.TxStore) *Store {
	return &Store{
		rooms:  make(map[string]*Room),
		wallet: w,
		txs:    txs,
	}
}

func normalizeCode(code string) string {
	return strings.ToUpper(strings.TrimSpace(code))
}

func normalizeMaxPlayers(n int) int {
	if n < MinPlayers {
		return DefaultMaxPlayers
	}
	if n > MaxPlayersLimit {
		return MaxPlayersLimit
	}
	return n
}

func generateCode() string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 6)
	max := big.NewInt(int64(len(chars)))
	for i := range b {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			b[i] = chars[i%len(chars)]
			continue
		}
		b[i] = chars[n.Int64()]
	}
	return string(b)
}

func randomSeat(seats []int) int {
	if len(seats) == 0 {
		return 1
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(len(seats))))
	if err != nil {
		return seats[0]
	}
	return seats[n.Int64()]
}

func activeSeats(r *Room) []int {
	out := make([]int, 0, len(r.Players))
	for i, p := range r.Players {
		if p != "" {
			out = append(out, i+1)
		}
	}
	return out
}

func activePlayerCount(r *Room) int {
	count := 0
	for _, p := range r.Players {
		if p != "" {
			count++
		}
	}
	return count
}

func allActiveReady(r *Room) bool {
	active := 0
	for i, p := range r.Players {
		if p == "" {
			continue
		}
		active++
		if i >= len(r.Ready) || !r.Ready[i] {
			return false
		}
	}
	return active >= MinPlayers
}

func allActiveRPSPicked(r *Room) bool {
	active := 0
	for i, p := range r.Players {
		if p == "" {
			continue
		}
		active++
		if i >= len(r.RPS) || r.RPS[i] == "" {
			return false
		}
	}
	return active >= MinPlayers
}

func resetRoundSelections(r *Room) {
	mp := normalizeMaxPlayers(r.MaxPlayers)
	r.MaxPlayers = mp
	r.Ready = make([]bool, mp)
	r.RPS = make([]string, mp)
}

func (s *Store) cleanupLocked(now time.Time) {
	for code, r := range s.rooms {
		if now.Sub(r.UpdatedAt) > roomTTL {
			delete(s.rooms, code)
		}
	}
}

func cloneRoomForSeat(r *Room, seat int) Room {
	cp := *r
	cp.MaxPlayers = normalizeMaxPlayers(r.MaxPlayers)
	cp.PlayerCount = activePlayerCount(r)
	cp.Players = append([]string(nil), r.Players...)
	cp.Ready = append([]bool(nil), r.Ready...)
	cp.RPS = append([]string(nil), r.RPS...)
	if r.State != nil {
		cp.State = append(json.RawMessage(nil), r.State...)
	}
	// Hide other players' RPS choices until every active player has chosen
	if !allActiveRPSPicked(r) {
		for i, p := range r.Players {
			if p == "" || i+1 == seat {
				continue
			}
			if i < len(cp.RPS) && cp.RPS[i] != "" {
				cp.RPS[i] = "picked"
			}
		}
	}
	return cp
}

func seatOf(r *Room, username string) int {
	for i, p := range r.Players {
		if p == username {
			return i + 1
		}
	}
	return 0
}

func firstEmptySlot(r *Room) int {
	for i, p := range r.Players {
		if p == "" {
			return i
		}
	}
	return -1
}

type OpenRoomSummary struct {
	Code        string    `json:"code"`
	GameID      string    `json:"gameId"`
	Host        string    `json:"host"`
	Bet         int64     `json:"bet"`
	PlayerCount int       `json:"playerCount"`
	MaxPlayers  int       `json:"maxPlayers"`
	CreatedAt   time.Time `json:"createdAt"`
}

func (s *Store) ListOpen(gameID string) []OpenRoomSummary {
	gameID = strings.TrimSpace(gameID)

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	out := make([]OpenRoomSummary, 0)
	for _, r := range s.rooms {
		mp := normalizeMaxPlayers(r.MaxPlayers)
		pc := activePlayerCount(r)
		if r.Status != StatusWaiting || pc >= mp {
			continue
		}
		if gameID != "" && r.GameID != gameID {
			continue
		}
		out = append(out, OpenRoomSummary{
			Code:        r.Code,
			GameID:      r.GameID,
			Host:        r.Players[0],
			Bet:         r.Bet,
			PlayerCount: pc,
			MaxPlayers:  mp,
			CreatedAt:   r.CreatedAt,
		})
	}
	return out
}

func (s *Store) Matchmake(gameID, username string, desiredBet ...int64) (Room, int, error) {
	var bet int64
	hasDesiredBet := false
	if len(desiredBet) > 0 && desiredBet[0] >= 0 {
		bet = desiredBet[0]
		hasDesiredBet = true
	}
	return s.MatchmakeWithOptions(gameID, username, bet, hasDesiredBet, DefaultMaxPlayers)
}

func (s *Store) MatchmakeWithOptions(gameID, username string, bet int64, hasDesiredBet bool, maxPlayers int) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
	}
	if bet < 0 {
		return Room{}, 0, ErrInvalidBet
	}
	mp := normalizeMaxPlayers(maxPlayers)

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	// Rejoin existing waiting room if already seated
	for _, r := range s.rooms {
		if r.GameID == gameID && r.Status == StatusWaiting {
			if st := seatOf(r, username); st > 0 {
				if hasDesiredBet && st == 1 {
					r.Bet = bet
				}
				return cloneRoomForSeat(r, st), st, nil
			}
		}
	}

	// Prefer exact bet + maxPlayers match first
	var fallback *Room
	for _, r := range s.rooms {
		rmp := normalizeMaxPlayers(r.MaxPlayers)
		slot := firstEmptySlot(r)
		if r.GameID != gameID || r.Status != StatusWaiting || slot < 0 || seatOf(r, username) > 0 {
			continue
		}
		if rmp == mp && (!hasDesiredBet || r.Bet == bet) {
			return s.seatPlayerLocked(r, slot, username, now), slot + 1, nil
		}
		if fallback == nil && rmp == mp {
			fallback = r
		}
	}

	if fallback != nil && !hasDesiredBet {
		slot := firstEmptySlot(fallback)
		if slot >= 0 {
			return s.seatPlayerLocked(fallback, slot, username, now), slot + 1, nil
		}
	}

	code := s.uniqueCodeLocked()
	players := make([]string, mp)
	players[0] = username
	r := &Room{
		Code:       code,
		GameID:     gameID,
		MaxPlayers: mp,
		Players:    players,
		Ready:      make([]bool, mp),
		RPS:        make([]string, mp),
		Status:     StatusWaiting,
		Phase:      PhaseWaiting,
		Bet:        bet,
		Version:    1,
		UpdatedBy:  username,
		CreatedAt:  now,
		UpdatedAt:  now,
	}
	s.rooms[code] = r
	return cloneRoomForSeat(r, 1), 1, nil
}

func (s *Store) seatPlayerLocked(r *Room, slot int, username string, now time.Time) Room {
	r.Players[slot] = username
	if activePlayerCount(r) >= normalizeMaxPlayers(r.MaxPlayers) {
		r.Status = StatusPlaying
		r.Phase = PhaseSetup
		resetRoundSelections(r)
	}
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = now
	return cloneRoomForSeat(r, slot+1)
}

func (s *Store) Create(gameID, username, requestedCode string, desiredBet ...int64) (Room, int, error) {
	var bet int64
	if len(desiredBet) > 0 && desiredBet[0] > 0 {
		bet = desiredBet[0]
	}
	return s.CreateWithOptions(gameID, username, requestedCode, bet, DefaultMaxPlayers)
}

func (s *Store) CreateWithOptions(gameID, username, requestedCode string, bet int64, maxPlayers int) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
	}
	if bet < 0 {
		return Room{}, 0, ErrInvalidBet
	}
	mp := normalizeMaxPlayers(maxPlayers)

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	code := normalizeCode(requestedCode)
	if code == "" || len(code) < 3 || len(code) > 12 {
		code = s.uniqueCodeLocked()
	} else if _, exists := s.rooms[code]; exists {
		code = s.uniqueCodeLocked()
	}

	players := make([]string, mp)
	players[0] = username
	r := &Room{
		Code:       code,
		GameID:     gameID,
		MaxPlayers: mp,
		Players:    players,
		Ready:      make([]bool, mp),
		RPS:        make([]string, mp),
		Status:     StatusWaiting,
		Phase:      PhaseWaiting,
		Bet:        bet,
		Version:    1,
		UpdatedBy:  username,
		CreatedAt:  now,
		UpdatedAt:  now,
	}
	s.rooms[code] = r
	return cloneRoomForSeat(r, 1), 1, nil
}

func (s *Store) Join(gameID, code, username string) (Room, int, error) {
	code = normalizeCode(code)
	if code == "" {
		return Room{}, 0, ErrRoomNotFound
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	if gameID != "" && r.GameID != gameID {
		return Room{}, 0, ErrRoomNotFound
	}

	if seat := seatOf(r, username); seat > 0 {
		return cloneRoomForSeat(r, seat), seat, nil
	}
	slot := firstEmptySlot(r)
	if slot < 0 {
		return Room{}, 0, ErrRoomFull
	}

	return s.seatPlayerLocked(r, slot, username, now), slot + 1, nil
}

// StartSetup lets the host begin setup early in a 3-4 player room once at least 2 players have joined.
func (s *Store) StartSetup(code, username string) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if seat != 1 {
		return cloneRoomForSeat(r, seat), seat, ErrNotHost
	}
	if r.Phase != PhaseWaiting {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}
	if activePlayerCount(r) < MinPlayers {
		return cloneRoomForSeat(r, seat), seat, ErrNotEnoughPlayers
	}

	r.Status = StatusPlaying
	r.Phase = PhaseSetup
	resetRoundSelections(r)
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) Get(code, username string) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.RLock()
	defer s.mu.RUnlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) SetBet(code, username string, bet int64) (Room, int, error) {
	if bet < 0 {
		return Room{}, 0, ErrInvalidBet
	}
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if r.Phase != PhaseSetup {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}

	r.Bet = bet
	r.Ready = make([]bool, normalizeMaxPlayers(r.MaxPlayers))
	r.Ready[seat-1] = true
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func rpsLabel(c string) string {
	switch c {
	case "rock":
		return "Đấm"
	case "paper":
		return "Lá"
	case "scissors":
		return "Kéo"
	default:
		return c
	}
}

func rpsWinner(c1, c2 string) int {
	if c1 == c2 {
		return 0
	}
	if (c1 == "rock" && c2 == "scissors") ||
		(c1 == "paper" && c2 == "rock") ||
		(c1 == "scissors" && c2 == "paper") {
		return 1
	}
	return 2
}

func (s *Store) SubmitRPS(ctx context.Context, code, username, choice string) (Room, int, error) {
	choice = strings.ToLower(strings.TrimSpace(choice))
	if choice != "rock" && choice != "paper" && choice != "scissors" {
		return Room{}, 0, ErrInvalidRPS
	}
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if r.Phase != PhaseSetup || r.FirstSeat != 0 {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}

	if len(r.RPS) < normalizeMaxPlayers(r.MaxPlayers) {
		r.RPS = make([]string, normalizeMaxPlayers(r.MaxPlayers))
	}
	r.RPS[seat-1] = choice
	r.RPSResult = ""

	seats := activeSeats(r)
	if allActiveRPSPicked(r) {
		if len(seats) == 2 {
			s1, s2 := seats[0], seats[1]
			wIdx := rpsWinner(r.RPS[s1-1], r.RPS[s2-1])
			l1 := rpsLabel(r.RPS[s1-1])
			l2 := rpsLabel(r.RPS[s2-1])
			if wIdx == 0 {
				r.RPSResult = fmt.Sprintf("Hòa (%s vs %s) — Chọn lại Đấm/Lá/Kéo!", l1, l2)
				r.RPS = make([]string, normalizeMaxPlayers(r.MaxPlayers))
			} else {
				wSeat := s1
				if wIdx == 2 {
					wSeat = s2
				}
				r.FirstSeat = wSeat
				r.RPSResult = fmt.Sprintf("P%d %s vs P%d %s → P%d (%s) đi trước!", s1, l1, s2, l2, wSeat, r.Players[wSeat-1])
				if allActiveReady(r) {
					if err := s.tryStartPlayingLocked(ctx, r); err != nil {
						return cloneRoomForSeat(r, seat), seat, err
					}
				}
			}
		} else {
			// 3-4P fair random draw among active seats to avoid endless multi-way RPS ties
			wSeat := randomSeat(seats)
			r.FirstSeat = wSeat
			r.RPSResult = fmt.Sprintf("Bốc thăm %d người → P%d (%s) đi trước!", len(seats), wSeat, r.Players[wSeat-1])
			if allActiveReady(r) {
				if err := s.tryStartPlayingLocked(ctx, r); err != nil {
					return cloneRoomForSeat(r, seat), seat, err
				}
			}
		}
	}

	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) tryStartPlayingLocked(ctx context.Context, r *Room) error {
	seats := activeSeats(r)
	if len(seats) < MinPlayers {
		return ErrNotEnoughPlayers
	}

	if r.Bet > 0 && s.wallet != nil {
		type debitedEntry struct {
			seat int
			name string
			bal  int64
		}
		debited := make([]debitedEntry, 0, len(seats))
		for _, st := range seats {
			name := r.Players[st-1]
			bal, err := s.wallet.Debit(ctx, name, r.Bet)
			if err != nil {
				// Atomic compensation: refund everyone already debited
				for _, d := range debited {
					_, _ = s.wallet.Credit(context.Background(), d.name, r.Bet)
				}
				r.Ready[st-1] = false
				return fmt.Errorf("người chơi %s không đủ %d xu", name, r.Bet)
			}
			debited = append(debited, debitedEntry{seat: st, name: name, bal: bal})
		}
		if s.txs != nil {
			for _, d := range debited {
				_, _ = s.txs.Record(ctx, wallet.Transaction{
					Admin:        "system",
					Target:       d.name,
					Amount:       -r.Bet,
					BalanceAfter: d.bal,
					Note:         fmt.Sprintf("Cược phòng #%s (%s)", r.Code, r.GameID),
				})
			}
		}
	}

	r.Phase = PhasePlaying
	r.RoundNum++
	r.WinnerSeat = 0
	r.State = nil
	return nil
}

func (s *Store) ReadyUp(ctx context.Context, code, username string) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if r.Phase != PhaseSetup {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}

	if len(r.Ready) < normalizeMaxPlayers(r.MaxPlayers) {
		r.Ready = make([]bool, normalizeMaxPlayers(r.MaxPlayers))
	}
	r.Ready[seat-1] = true

	// For 3-4P rooms, allow starting smoothly by picking firstSeat randomly if not chosen yet
	seats := activeSeats(r)
	if len(seats) >= 3 && r.FirstSeat == 0 && allActiveReady(r) {
		wSeat := randomSeat(seats)
		r.FirstSeat = wSeat
		r.RPSResult = fmt.Sprintf("Bốc thăm %d người → P%d (%s) đi trước!", len(seats), wSeat, r.Players[wSeat-1])
	}

	if allActiveReady(r) && r.FirstSeat > 0 {
		if err := s.tryStartPlayingLocked(ctx, r); err != nil {
			return cloneRoomForSeat(r, seat), seat, err
		}
	}

	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) FinishRound(ctx context.Context, code, username string, winnerSeat int) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	// Idempotent if already finished
	if r.Phase == PhaseFinished {
		return cloneRoomForSeat(r, seat), seat, nil
	}
	if r.Phase != PhasePlaying {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}

	seats := activeSeats(r)
	if winnerSeat < 0 || winnerSeat > len(r.Players) || (winnerSeat > 0 && r.Players[winnerSeat-1] == "") {
		winnerSeat = 0
	}

	if r.Bet > 0 && s.wallet != nil {
		if winnerSeat > 0 {
			winnerName := r.Players[winnerSeat-1]
			pot := r.Bet * int64(len(seats))
			bal, err := s.wallet.Credit(ctx, winnerName, pot)
			if err == nil && s.txs != nil {
				_, _ = s.txs.Record(ctx, wallet.Transaction{
					Admin:        "system",
					Target:       winnerName,
					Amount:       pot,
					BalanceAfter: bal,
					Note:         fmt.Sprintf("Thắng phòng #%s (%s)", r.Code, r.GameID),
				})
			}
		} else {
			// Draw: refund every active player
			for _, st := range seats {
				p := r.Players[st-1]
				bal, err := s.wallet.Credit(ctx, p, r.Bet)
				if err == nil && s.txs != nil {
					_, _ = s.txs.Record(ctx, wallet.Transaction{
						Admin:        "system",
						Target:       p,
						Amount:       r.Bet,
						BalanceAfter: bal,
						Note:         fmt.Sprintf("Hòa phòng #%s (%s)", r.Code, r.GameID),
					})
				}
			}
		}
	}

	r.WinnerSeat = winnerSeat
	if winnerSeat > 0 && len(seats) > 0 {
		nextIdx := 0
		for i, st := range seats {
			if st == winnerSeat {
				nextIdx = (i + 1) % len(seats)
				break
			}
		}
		r.LastLoserSeat = seats[nextIdx]
	} else if len(seats) > 0 {
		nextIdx := 0
		for i, st := range seats {
			if st == r.FirstSeat {
				nextIdx = (i + 1) % len(seats)
				break
			}
		}
		r.LastLoserSeat = seats[nextIdx]
	}
	r.Phase = PhaseFinished
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) Rematch(code, username string) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if r.Phase != PhaseFinished && r.Phase != PhasePlaying {
		return cloneRoomForSeat(r, seat), seat, ErrInvalidPhase
	}

	seats := activeSeats(r)
	nextFirst := r.LastLoserSeat
	valid := false
	for _, st := range seats {
		if st == nextFirst {
			valid = true
			break
		}
	}
	if !valid && len(seats) > 0 {
		nextFirst = seats[0]
		for i, st := range seats {
			if st == r.FirstSeat {
				nextFirst = seats[(i+1)%len(seats)]
				break
			}
		}
	}

	r.Phase = PhaseSetup
	r.FirstSeat = nextFirst
	r.WinnerSeat = 0
	resetRoundSelections(r)
	r.RPSResult = fmt.Sprintf("Người thua / lượt kế (P%d — %s) được đi trước!", nextFirst, r.Players[nextFirst-1])
	r.State = nil
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) UpdateState(code, username string, expectedVersion int64, state json.RawMessage) (Room, int, error) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return Room{}, 0, ErrRoomNotFound
	}
	seat := seatOf(r, username)
	if seat == 0 {
		return Room{}, 0, ErrNotInRoom
	}
	if expectedVersion > 0 && r.Version != expectedVersion {
		return cloneRoomForSeat(r, seat), seat, ErrVersionConflict
	}

	r.State = append(json.RawMessage(nil), state...)
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoomForSeat(r, seat), seat, nil
}

func (s *Store) Leave(code, username string) {
	code = normalizeCode(code)

	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[code]
	if !ok {
		return
	}
	idx := seatOf(r, username) - 1
	if idx < 0 {
		return
	}

	// Compact remaining players to the front so host stays at seat 1
	remaining := make([]string, 0, len(r.Players))
	for i, p := range r.Players {
		if i != idx && p != "" {
			remaining = append(remaining, p)
		}
	}
	if len(remaining) == 0 {
		delete(s.rooms, code)
		return
	}

	mp := normalizeMaxPlayers(r.MaxPlayers)
	nextPlayers := make([]string, mp)
	copy(nextPlayers, remaining)
	r.Players = nextPlayers

	// Keep active round if >= 2 remain in setup/waiting, otherwise drop back to waiting
	if len(remaining) < MinPlayers {
		r.Status = StatusWaiting
		r.Phase = PhaseWaiting
	} else {
		r.Status = StatusPlaying
		r.Phase = PhaseSetup
	}
	resetRoundSelections(r)
	r.RPSResult = ""
	r.FirstSeat = 0
	r.LastLoserSeat = 0
	r.WinnerSeat = 0
	r.State = nil
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
}

func (s *Store) uniqueCodeLocked() string {
	for i := 0; i < 20; i++ {
		c := generateCode()
		if _, exists := s.rooms[c]; !exists {
			return c
		}
	}
	return generateCode()
}
