package doantonho

import (
	"context"
	"sync"
)

const defaultHistoryLimit = 20

type RoundStore interface {
	Save(ctx context.Context, res RoundResult) (RoundResult, error)
	ListByPlayer(ctx context.Context, playerID string, limit int) ([]RoundResult, error)
}

type MemoryRoundStore struct {
	mu      sync.Mutex
	nextID  int64
	history map[string][]RoundResult
}

func NewMemoryRoundStore() *MemoryRoundStore {
	return &MemoryRoundStore{
		history: make(map[string][]RoundResult),
	}
}

func (s *MemoryRoundStore) Save(_ context.Context, res RoundResult) (RoundResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.nextID++
	res.ID = s.nextID

	list := append([]RoundResult{res}, s.history[res.PlayerID]...)
	if len(list) > defaultHistoryLimit {
		list = list[:defaultHistoryLimit]
	}
	s.history[res.PlayerID] = list
	return res, nil
}

func (s *MemoryRoundStore) ListByPlayer(_ context.Context, playerID string, limit int) ([]RoundResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	src := s.history[playerID]
	if limit > 0 && len(src) > limit {
		src = src[:limit]
	}
	out := make([]RoundResult, len(src))
	copy(out, src)
	return out, nil
}
