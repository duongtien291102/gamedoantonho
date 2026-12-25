package doantonho

import (
	"context"
	"testing"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

func TestClassifyTotal(t *testing.T) {
	if got := ClassifyTotal(10); got != SideSmall {
		t.Fatalf("expected %q for 10, got %q", SideSmall, got)
	}
	if got := ClassifyTotal(11); got != SideBig {
		t.Fatalf("expected %q for 11, got %q", SideBig, got)
	}
}

func TestEnginePlayWinAndLose(t *testing.T) {
	ctx := context.Background()
	store := wallet.NewMemoryStore(1000)
	rounds := NewMemoryRoundStore()

	winEngine := NewEngineWithRoller(store, rounds, func() ([3]int, error) {
		return [3]int{4, 4, 5}, nil // total = 13 => to
	})

	res, err := winEngine.Play(ctx, "p1", PlayRequest{Choice: SideBig, Bet: 200})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !res.Won || res.Total != 13 || res.Payout != 400 || res.Balance != 1200 {
		t.Fatalf("unexpected win result: %+v", res)
	}

	loseEngine := NewEngineWithRoller(store, rounds, func() ([3]int, error) {
		return [3]int{1, 2, 3}, nil // total = 6 => nho
	})

	res2, err := loseEngine.Play(ctx, "p1", PlayRequest{Choice: SideBig, Bet: 300})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res2.Won || res2.Total != 6 || res2.Payout != 0 || res2.Balance != 900 {
		t.Fatalf("unexpected lose result: %+v", res2)
	}

	hist, err := loseEngine.History(ctx, "p1")
	if err != nil || len(hist) != 2 {
		t.Fatalf("expected 2 history items, got %d (err=%v)", len(hist), err)
	}
}

func TestEngineRejectsInvalidInput(t *testing.T) {
	ctx := context.Background()
	store := wallet.NewMemoryStore(100)
	engine := NewEngine(store, NewMemoryRoundStore())

	if _, err := engine.Play(ctx, "p1", PlayRequest{Choice: "khac", Bet: 10}); err != ErrInvalidChoice {
		t.Fatalf("expected ErrInvalidChoice, got %v", err)
	}
	if _, err := engine.Play(ctx, "p1", PlayRequest{Choice: SideSmall, Bet: 500}); err != wallet.ErrInsufficientBalance {
		t.Fatalf("expected ErrInsufficientBalance, got %v", err)
	}
}
