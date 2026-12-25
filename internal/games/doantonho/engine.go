package doantonho

import (
	"context"
	"crypto/rand"
	"errors"
	"math/big"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

var ErrInvalidChoice = errors.New("lựa chọn không hợp lệ, chỉ nhận 'to' hoặc 'nho'")

type Roller func() ([3]int, error)

type Engine struct {
	wallet wallet.Store
	rounds RoundStore
	roll   Roller
}

func NewEngine(w wallet.Store, rounds RoundStore) *Engine {
	if rounds == nil {
		rounds = NewMemoryRoundStore()
	}
	return &Engine{
		wallet: w,
		rounds: rounds,
		roll:   cryptoRoll3Dice,
	}
}

func NewEngineWithRoller(w wallet.Store, rounds RoundStore, roll Roller) *Engine {
	e := NewEngine(w, rounds)
	e.roll = roll
	return e
}

func (e *Engine) Play(ctx context.Context, playerID string, req PlayRequest) (RoundResult, error) {
	if req.Choice != SideBig && req.Choice != SideSmall {
		return RoundResult{}, ErrInvalidChoice
	}

	balAfterBet, err := e.wallet.Debit(ctx, playerID, req.Bet)
	if err != nil {
		return RoundResult{}, err
	}

	dice, err := e.roll()
	if err != nil {
		_, _ = e.wallet.Credit(context.Background(), playerID, req.Bet)
		return RoundResult{}, err
	}

	total := dice[0] + dice[1] + dice[2]
	outcome := ClassifyTotal(total)
	won := outcome == req.Choice

	var payout int64
	finalBalance := balAfterBet
	if won {
		payout = req.Bet * 2
		finalBalance, err = e.wallet.Credit(ctx, playerID, payout)
		if err != nil {
			return RoundResult{}, err
		}
	}

	res := RoundResult{
		PlayerID:  playerID,
		Choice:    req.Choice,
		Bet:       req.Bet,
		Dice:      dice,
		Total:     total,
		Outcome:   outcome,
		Won:       won,
		Payout:    payout,
		Balance:   finalBalance,
		CreatedAt: time.Now().UTC(),
	}

	saved, err := e.rounds.Save(ctx, res)
	if err != nil {
		return res, nil
	}
	return saved, nil
}

func (e *Engine) History(ctx context.Context, playerID string) ([]RoundResult, error) {
	return e.rounds.ListByPlayer(ctx, playerID, defaultHistoryLimit)
}

func ClassifyTotal(total int) Side {
	if total >= 11 {
		return SideBig
	}
	return SideSmall
}

func cryptoRoll3Dice() ([3]int, error) {
	var dice [3]int
	six := big.NewInt(6)
	for i := range dice {
		n, err := rand.Int(rand.Reader, six)
		if err != nil {
			return dice, err
		}
		dice[i] = int(n.Int64()) + 1
	}
	return dice, nil
}
