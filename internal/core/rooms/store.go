package rooms

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"math/big"
	"strings"
	"sync"
	"time"
)

var (
	ErrRoomNotFound  = errors.New("không tìm thấy phòng")
	ErrRoomFull      = errors.New("phòng đã đủ 2 người chơi")
	ErrNotInRoom     = errors.New("bạn không ở trong phòng này")
	ErrVersionConflict = errors.New("trạng thái phòng đã được cập nhật, đang đồng bộ lại")
	ErrInvalidGame   = errors.New("mã trò chơi không hợp lệ")
)

const (
	StatusWaiting = "waiting"
	StatusPlaying = "playing"
	roomTTL       = 2 * time.Hour
)

type Room struct {
	Code      string          `json:"code"`
	GameID    string          `json:"gameId"`
	Players   [2]string       `json:"players"`
	Status    string          `json:"status"`
	State     json.RawMessage `json:"state,omitempty"`
	Version   int64           `json:"version"`
	UpdatedBy string          `json:"updatedBy,omitempty"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

type Store struct {
	mu    sync.RWMutex
	rooms map[string]*Room
}

func NewStore() *Store {
	return &Store{
		rooms: make(map[string]*Room),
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

func cloneRoom(r *Room) Room {
	cp := *r
	if r.State != nil {
		cp.State = append(json.RawMessage(nil), r.State...)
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

// Matchmake finds an open waiting room for gameID (hosted by someone else) or creates a new one.
func (s *Store) Matchmake(gameID, username string) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupLocked(now)

	// Re-use if user already has a waiting room for this game
	for _, r := range s.rooms {
		if r.GameID == gameID && r.Status == StatusWaiting && r.Players[0] == username {
			return cloneRoom(r), 1, nil
		}
	}

	// Join another player's waiting room
	for _, r := range s.rooms {
		if r.GameID == gameID && r.Status == StatusWaiting && r.Players[1] == "" && r.Players[0] != username {
			r.Players[1] = username
			r.Status = StatusPlaying
			r.Version++
			r.UpdatedBy = username
			r.UpdatedAt = now
			return cloneRoom(r), 2, nil
		}
	}

	// Otherwise create a new waiting room
	code := s.uniqueCodeLocked()
	r := &Room{
		Code:      code,
		GameID:    gameID,
		Players:   [2]string{username, ""},
		Status:    StatusWaiting,
		Version:   1,
		UpdatedBy: username,
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.rooms[code] = r
	return cloneRoom(r), 1, nil
}

func (s *Store) Create(gameID, username, requestedCode string) (Room, int, error) {
	gameID = strings.TrimSpace(gameID)
	if gameID == "" {
		return Room{}, 0, ErrInvalidGame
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
		Version:   1,
		UpdatedBy: username,
		CreatedAt: now,
		UpdatedAt: now,
	}
	s.rooms[code] = r
	return cloneRoom(r), 1, nil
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
		return cloneRoom(r), seat, nil
	}
	if r.Players[1] != "" {
		return Room{}, 0, ErrRoomFull
	}

	r.Players[1] = username
	r.Status = StatusPlaying
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = now
	return cloneRoom(r), 2, nil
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
	return cloneRoom(r), seat, nil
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
		return cloneRoom(r), seat, ErrVersionConflict
	}

	r.State = append(json.RawMessage(nil), state...)
	r.Version++
	r.UpdatedBy = username
	r.UpdatedAt = time.Now().UTC()
	return cloneRoom(r), seat, nil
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
