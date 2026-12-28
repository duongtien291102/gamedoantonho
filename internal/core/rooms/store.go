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
	ErrRoomNotFound    = errors.New("không tìm thấy phòng")
	ErrRoomFull        = errors.New("phòng đã đủ 2 người chơi")
	ErrNotInRoom       = errors.New("bạn không ở trong phòng này")
	ErrVersionConflict = errors.New("trạng thái phòng đã được cập nhật, đang đồng bộ lại")
	ErrInvalidGame     = errors.New("mã trò chơi không hợp lệ")
	ErrInvalidBet      = errors.New("mức cược không hợp lệ")
	ErrInvalidRPS      = errors.New("lựa chọn phải là Đấm, Lá hoặc Kéo")
	ErrInvalidPhase    = errors.New("trạng thái phòng không hợp lệ cho thao tác này")
)

const (
	StatusWaiting  = "waiting"
	StatusPlaying  = "playing"
	PhaseWaiting   = "waiting"
	PhaseSetup     = "setup"
	PhasePlaying   = "playing"
	PhaseFinished  = "finished"
	roomTTL        = 2 * time.Hour
)

type Room struct {
	Code          string          `json:"code"`
	GameID        string          `json:"gameId"`
	Players       [2]string       `json:"players"`
	Status        string          `json:"status"`
	Phase         string          `json:"phase"`
	Bet           int64           `json:"bet"`
	Ready         [2]bool         `json:"ready"`
	RPS           [2]string       `json:"rps"`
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

func (s *Store) cleanupLocked(now time.Time) {
	for code, r := range s.rooms {
		if now.Sub(r.UpdatedAt) > roomTTL {
			delete(s.rooms, code)
		}
	}
}

func cloneRoomForSeat(r *Room, seat int) Room {
	cp := *r
	if r.State != nil {
		cp.State = append(json.RawMessage(nil), r.State...)
	}
	// Hide opponent's RPS choice until both players have chosen
	if r.RPS[0] == "" || r.RPS[1] == "" {
		if seat == 1 && cp.RPS[1] != "" {
			cp.RPS[1] = "picked"
		} else if seat == 2 && cp.RPS[0] != "" {
			cp.RPS[0] = "picked"
		}
	}
	return cp
}

func seatOf(r *Room, username string) int {
	if r.Players[0] == username {
		return 1
	}
	if r.Players[1] == username {
		return 2
	}
	return 0
}

type OpenRoomSummary struct {
	Code      string    `json:"code"`
	GameID    string    `json:"gameId"`
	Host      string    `json:"host"`
	Bet       int64     `json:"bet"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Store) ListOpen(gameID string) []OpenRoomSummary {
	gameID = strings.TrimSpace(gameID)

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	out := make([]OpenRoomSummary, 0)
	for _, r := range s.rooms {
		if r.Status != StatusWaiting || r.Players[1] != "" {
			continue
		}
		if gameID != "" && r.GameID != gameID {
			continue
		}
		out = append(out, OpenRoomSummary{
			Code:      r.Code,
			GameID:    r.GameID,
			Host:      r.Players[0],
			Bet:       r.Bet,
			CreatedAt: r.CreatedAt,
		})
	}
	return out
}

func (s *Store) Matchmake(gameID, username string, desiredBet ...int64) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
	}

	var bet int64
	hasDesiredBet := false
	if len(desiredBet) > 0 && desiredBet[0] >= 0 {
		bet = desiredBet[0]
		hasDesiredBet = true
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	for _, r := range s.rooms {
		if r.GameID == gameID && r.Status == StatusWaiting && r.Players[0] == username {
			if hasDesiredBet {
				r.Bet = bet
			}
			return cloneRoomForSeat(r, 1), 1, nil
		}
	}

	// Prefer exact bet match first, otherwise any open room if desiredBet wasn't specified
	var fallback *Room
	for _, r := range s.rooms {
		if r.GameID == gameID && r.Status == StatusWaiting && r.Players[1] == "" && r.Players[0] != username {
			if !hasDesiredBet || r.Bet == bet {
				r.Players[1] = username
				r.Status = StatusPlaying
				r.Phase = PhaseSetup
				r.Version++
				r.UpdatedBy = username
				r.UpdatedAt = now
				return cloneRoomForSeat(r, 2), 2, nil
			}
			if fallback == nil {
				fallback = r
			}
		}
	}

	if fallback != nil && !hasDesiredBet {
		fallback.Players[1] = username
		fallback.Status = StatusPlaying
		fallback.Phase = PhaseSetup
		fallback.Version++
		fallback.UpdatedBy = username
		fallback.UpdatedAt = now
		return cloneRoomForSeat(fallback, 2), 2, nil
	}

	code := s.uniqueCodeLocked()
	r := &Room{
		Code:      code,
		GameID:    gameID,
		Players:   [2]string{username, ""},
		Status:    StatusWaiting,
		Phase:     PhaseWaiting,
		Bet:       bet,
		Version:   1,
		UpdatedBy: username,
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.rooms[code] = r
	return cloneRoomForSeat(r, 1), 1, nil
}

func (s *Store) Create(gameID, username, requestedCode string, desiredBet ...int64) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
	}

	var bet int64
	if len(desiredBet) > 0 && desiredBet[0] > 0 {
		bet = desiredBet[0]
	}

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

	r := &Room{
		Code:      code,
		GameID:    gameID,
		Players:   [2]string{username, ""},
		Status:    StatusWaiting,
		Phase:     PhaseWaiting,
		Bet:       bet,
		Version:   1,
		UpdatedBy: username,
		CreatedAt: now,
		UpdatedAt: now,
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
	if r.Players[1] != "" {
		return Room{}, 0, ErrRoomFull
	}

	r.Players[1] = username
	r.Status = StatusPlaying
	r.Phase = PhaseSetup
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = now
	return cloneRoomForSeat(r, 2), 2, nil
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
	r.Ready = [2]bool{false, false}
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

	r.RPS[seat-1] = choice
	r.RPSResult = ""

	if r.RPS[0] != "" && r.RPS[1] != "" {
		w := rpsWinner(r.RPS[0], r.RPS[1])
		l1 := rpsLabel(r.RPS[0])
		l2 := rpsLabel(r.RPS[1])
		if w == 0 {
			r.RPSResult = fmt.Sprintf("Hòa (%s vs %s) — Chọn lại Đấm/Lá/Kéo!", l1, l2)
			r.RPS = [2]string{"", ""}
		} else {
			r.FirstSeat = w
			r.RPSResult = fmt.Sprintf("P1 %s vs P2 %s → P%d (%s) đi trước!", l1, l2, w, r.Players[w-1])
			if r.Ready[0] && r.Ready[1] {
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
	if r.Bet > 0 && s.wallet != nil {
		bal1, err := s.wallet.Debit(ctx, r.Players[0], r.Bet)
		if err != nil {
			r.Ready[0] = false
			return fmt.Errorf("người chơi %s không đủ %d xu", r.Players[0], r.Bet)
		}
		bal2, err := s.wallet.Debit(ctx, r.Players[1], r.Bet)
		if err != nil {
			_, _ = s.wallet.Credit(context.Background(), r.Players[0], r.Bet)
			r.Ready[1] = false
			return fmt.Errorf("người chơi %s không đủ %d xu", r.Players[1], r.Bet)
		}
		if s.txs != nil {
			_, _ = s.txs.Record(ctx, wallet.Transaction{
				Admin:        "system",
				Target:       r.Players[0],
				Amount:       -r.Bet,
				BalanceAfter: bal1,
				Note:         fmt.Sprintf("Cược phòng #%s (%s)", r.Code, r.GameID),
			})
			_, _ = s.txs.Record(ctx, wallet.Transaction{
				Admin:        "system",
				Target:       r.Players[1],
				Amount:       -r.Bet,
				BalanceAfter: bal2,
				Note:         fmt.Sprintf("Cược phòng #%s (%s)", r.Code, r.GameID),
			})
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

	r.Ready[seat-1] = true

	// Start round only if both players are ready AND firstSeat is decided
	if r.Ready[0] && r.Ready[1] && r.FirstSeat > 0 {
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
	if winnerSeat < 0 || winnerSeat > 2 {
		winnerSeat = 0
	}

	if r.Bet > 0 && s.wallet != nil {
		if winnerSeat == 1 || winnerSeat == 2 {
			winnerName := r.Players[winnerSeat-1]
			pot := r.Bet * 2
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
			// Draw: refund both players
			for _, p := range r.Players {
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
	if winnerSeat == 1 {
		r.LastLoserSeat = 2
	} else if winnerSeat == 2 {
		r.LastLoserSeat = 1
	} else if r.FirstSeat == 1 {
		r.LastLoserSeat = 2
	} else {
		r.LastLoserSeat = 1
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

	// Loser of the most recent round goes first; if no loser recorded, alternate
	nextFirst := r.LastLoserSeat
	if nextFirst == 0 {
		if r.FirstSeat == 1 {
			nextFirst = 2
		} else {
			nextFirst = 1
		}
	}

	r.Phase = PhaseSetup
	r.FirstSeat = nextFirst
	r.WinnerSeat = 0
	r.Ready = [2]bool{false, false}
	r.RPS = [2]string{"", ""}
	r.RPSResult = fmt.Sprintf("Người thua ván trước (P%d — %s) được đi trước!", nextFirst, r.Players[nextFirst-1])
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
	if r.Players[0] == username {
		if r.Players[1] != "" {
			r.Players[0] = r.Players[1]
			r.Players[1] = ""
			r.Status = StatusWaiting
			r.Phase = PhaseWaiting
			r.Ready = [2]bool{false, false}
			r.RPS = [2]string{"", ""}
			r.RPSResult = ""
			r.FirstSeat = 0
			r.LastLoserSeat = 0
			r.WinnerSeat = 0
			r.State = nil
			r.Version++
			r.UpdatedAt = time.Now().UTC()
		} else {
			delete(s.rooms, code)
		}
		return
	}
	if r.Players[1] == username {
		r.Players[1] = ""
		r.Status = StatusWaiting
		r.Phase = PhaseWaiting
		r.Ready = [2]bool{false, false}
		r.RPS = [2]string{"", ""}
		r.RPSResult = ""
		r.FirstSeat = 0
		r.LastLoserSeat = 0
		r.WinnerSeat = 0
		r.State = nil
		r.Version++
		r.UpdatedAt = time.Now().UTC()
	}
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
