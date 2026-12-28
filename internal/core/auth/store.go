package auth

import (
	"context"
	"sort"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type Store interface {
	CreateUser(ctx context.Context, username, password string, role Role) (User, error)
	CreateUserWithConsent(ctx context.Context, username, password string, role Role, consentVersion string) (User, error)
	UpdatePassword(ctx context.Context, username, newPassword string) error
	DeleteUser(ctx context.Context, username string) error
	Authenticate(ctx context.Context, username, password string) (User, error)
	FindByUsername(ctx context.Context, username string) (User, error)
	ListUsers(ctx context.Context) ([]User, error)
	EnsureAdmin(ctx context.Context, username, password string) error
}

type MemoryStore struct {
	mu    sync.RWMutex
	users map[string]User
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		users: make(map[string]User),
	}
}

func (s *MemoryStore) CreateUser(ctx context.Context, username, password string, role Role) (User, error) {
	return s.CreateUserWithConsent(ctx, username, password, role, "")
}

func (s *MemoryStore) CreateUserWithConsent(_ context.Context, username, password string, role Role, consentVersion string) (User, error) {
	u, err := ValidateCredentials(username, password)
	if err != nil {
		return User{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if _, exists := s.users[u]; exists {
		return User{}, ErrUserExists
	}

	now := time.Now().UTC()
	user := User{
		Username:     u,
		PasswordHash: string(hash),
		Role:         role,
		CreatedAt:    now,
	}
	if consentVersion != "" {
		user.ConsentAccepted = true
		user.ConsentAt = &now
		user.ConsentVersion = consentVersion
	}
	s.users[u] = user
	return user, nil
}

func (s *MemoryStore) UpdatePassword(_ context.Context, username, newPassword string) error {
	u := NormalizeUsername(username)
	if len(newPassword) < 4 || len(newPassword) > 72 {
		return ErrInvalidPassword
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	user, ok := s.users[u]
	if !ok {
		return ErrUserNotFound
	}
	user.PasswordHash = string(hash)
	s.users[u] = user
	return nil
}

func (s *MemoryStore) DeleteUser(_ context.Context, username string) error {
	u := NormalizeUsername(username)
	s.mu.Lock()
	defer s.mu.Unlock()
	user, ok := s.users[u]
	if !ok {
		return ErrUserNotFound
	}
	if user.Role == RoleAdmin {
		return ErrCannotDeleteAdmin
	}
	delete(s.users, u)
	return nil
}

func (s *MemoryStore) Authenticate(_ context.Context, username, password string) (User, error) {
	u := NormalizeUsername(username)
	s.mu.RLock()
	user, ok := s.users[u]
	s.mu.RUnlock()
	if !ok {
		return User{}, ErrInvalidCreds
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
		return User{}, ErrInvalidCreds
	}
	return user, nil
}

func (s *MemoryStore) FindByUsername(_ context.Context, username string) (User, error) {
	u := NormalizeUsername(username)
	s.mu.RLock()
	user, ok := s.users[u]
	s.mu.RUnlock()
	if !ok {
		return User{}, ErrUserNotFound
	}
	return user, nil
}

func (s *MemoryStore) ListUsers(_ context.Context) ([]User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]User, 0, len(s.users))
	for _, u := range s.users {
		out = append(out, u)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (s *MemoryStore) EnsureAdmin(ctx context.Context, username, password string) error {
	_, err := s.CreateUser(ctx, username, password, RoleAdmin)
	if err == ErrUserExists {
		return nil
	}
	return err
}
