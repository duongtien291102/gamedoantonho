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

func TestEvaluateBetsSicBoRules(t *testing.T) {
	// Bão [2,2,2]: Tài và Xỉu đều thua, bao_any ăn 30:1 (x31), triple_2 ăn 180:1 (x181)
	if won, _ := EvaluateBet("tai", 100, [3]int{2, 2, 2}); won {
		t.Fatal("expected tai to lose on triple")
	}
	if won, _ := EvaluateBet("xiu", 100, [3]int{2, 2, 2}); won {
		t.Fatal("expected xiu to lose on triple")
	}
	if won, payout := EvaluateBet("bao_any", 100, [3]int{2, 2, 2}); !won || payout != 3100 {
		t.Fatalf("expected bao_any win 3100, got won=%v payout=%d", won, payout)
	}
	if won, payout := EvaluateBet("triple_2", 10, [3]int{2, 2, 2}); !won || payout != 1810 {
		t.Fatalf("expected triple_2 win 1810, got won=%v payout=%d", won, payout)
	}

	// Tổng 4 [1,1,2]: total_4 ăn 60:1 (x61), double_1 ăn 10:1 (x11), pair_1_2 ăn 5:1 (x6), single_1 đôi ăn 2:1 (x3)
	if won, payout := EvaluateBet("total_4", 100, [3]int{1, 1, 2}); !won || payout != 6100 {
		t.Fatalf("expected total_4 win 6100, got won=%v payout=%d", won, payout)
	}
	if won, payout := EvaluateBet("double_1", 100, [3]int{1, 1, 2}); !won || payout != 1100 {
		t.Fatalf("expected double_1 win 1100, got won=%v payout=%d", won, payout)
	}
	if won, payout := EvaluateBet("pair_1_2", 100, [3]int{1, 1, 2}); !won || payout != 600 {
		t.Fatalf("expected pair_1_2 win 600, got won=%v payout=%d", won, payout)
	}
	if won, payout := EvaluateBet("single_1", 100, [3]int{1, 1, 2}); !won || payout != 300 {
		t.Fatalf("expected single_1 double win 300, got won=%v payout=%d", won, payout)
	}
}

func TestEnginePlayWinLoseAndMultiBet(t *testing.T) {
	ctx := context.Background()
	store := wallet.NewMemoryStore(1000)
	rounds := NewMemoryRoundStore()

	winEngine := NewEngineWithRoller(store, rounds, func() ([3]int, error) {
		return [3]int{4, 4, 5}, nil // total = 13 => tai
	})

	// Legacy format still works
	res, err := winEngine.Play(ctx, "p1", PlayRequest{Choice: SideBig, Bet: 200})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !res.Won || res.Total != 13 || res.Payout != 400 || res.Balance != 1200 {
		t.Fatalf("unexpected win result: %+v", res)
	}

	// Multi-bet format: tai (100) wins 200 + double_4 (50) wins 550 = 750; totalBet = 150
	resMulti, err := winEngine.Play(ctx, "p1", PlayRequest{
		Bets: []BetItem{
			{Type: "tai", Amount: 100},
			{Type: "double_4", Amount: 50},
		},
	})
	if err != nil {
		t.Fatalf("unexpected multi-bet error: %v", err)
	}
	if resMulti.TotalBet != 150 || resMulti.Payout != 750 || resMulti.Balance != 1800 {
		t.Fatalf("unexpected multi-bet result: %+v", resMulti)
	}

	stats, err := winEngine.Stats(ctx, "p1")
	if err != nil || stats.TotalRounds != 2 || stats.BestStreak != 2 || stats.TaiCount != 2 {
		t.Fatalf("unexpected stats: %+v (err=%v)", stats, err)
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
