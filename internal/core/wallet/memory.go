package wallet

import (
	"context"
	"sync"
)

type MemoryStore struct {
	mu             sync.RWMutex
	initialBalance int64
	balances       map[string]int64
}

func NewMemoryStore(initialBalance int64) *MemoryStore {
	if initialBalance <= 0 {
		initialBalance = 1000
	}
	return &MemoryStore{
		initialBalance: initialBalance,
		balances:       make(map[string]int64),
	}
}

func (s *MemoryStore) Balance(_ context.Context, playerID string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ensurePlayerLocked(playerID), nil
}

func (s *MemoryStore) Debit(_ context.Context, playerID string, amount int64) (int64, error) {
	if amount <= 0 {
		return 0, ErrInvalidAmount
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	bal := s.ensurePlayerLocked(playerID)
	if bal < amount {
		return bal, ErrInsufficientBalance
	}
	bal -= amount
	s.balances[playerID] = bal
	return bal, nil
}

func (s *MemoryStore) Credit(_ context.Context, playerID string, amount int64) (int64, error) {
	if amount <= 0 {
		return 0, ErrInvalidAmount
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	bal := s.ensurePlayerLocked(playerID)
	bal += amount
	s.balances[playerID] = bal
	return bal, nil
}

func (s *MemoryStore) Reset(_ context.Context, playerID string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.balances[playerID] = s.initialBalance
	return s.initialBalance, nil
}

func (s *MemoryStore) ensurePlayerLocked(playerID string) int64 {
	bal, ok := s.balances[playerID]
	if !ok {
		bal = s.initialBalance
		s.balances[playerID] = bal
	}
	return bal
}
