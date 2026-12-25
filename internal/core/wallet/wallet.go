package wallet

import (
	"context"
	"errors"
)

var (
	ErrInvalidAmount       = errors.New("số xu phải lớn hơn 0")
	ErrInsufficientBalance = errors.New("số dư không đủ")
)

// Store định nghĩa interface ví xu dùng chung cho tất cả game.
type Store interface {
	Balance(ctx context.Context, playerID string) (int64, error)
	Debit(ctx context.Context, playerID string, amount int64) (int64, error)
	Credit(ctx context.Context, playerID string, amount int64) (int64, error)
	Reset(ctx context.Context, playerID string) (int64, error)
}
