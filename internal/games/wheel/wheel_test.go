package wheel

import (
	"context"
	"testing"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

func TestWheelFreeAndPaidSpin(t *testing.T) {
	ctx := context.Background()
	w := wallet.NewMemoryStore(5000)
	txs := wallet.NewMemoryTxStore()
	st := NewMemoryStore()
	eng := NewEngine(w, txs, st)

	freeAvail, bal, _, _, err := eng.Status(ctx, "alice")
	if err != nil || !freeAvail || bal != 5000 {
		t.Fatalf("expected freeAvail=true bal=5000, got free=%v bal=%d err=%v", freeAvail, bal, err)
	}

	// First spin uses daily free spin (cost=0)
	res1, err := eng.Spin(ctx, "alice")
	if err != nil || !res1.Record.UsedFree || res1.Record.Cost != 0 {
		t.Fatalf("expected free spin, got %+v err=%v", res1, err)
	}

	// Second spin same day costs SpinCost (2000)
	res2, err := eng.Spin(ctx, "alice")
	if err != nil || res2.Record.UsedFree || res2.Record.Cost != SpinCost {
		t.Fatalf("expected paid spin cost=%d, got %+v err=%v", SpinCost, res2, err)
	}

	// Verify weight sum = 95 and 6 prizes
	if len(Prizes) != 6 {
		t.Fatalf("expected 6 prizes, got %d", len(Prizes))
	}
	sum := 0
	for _, p := range Prizes {
		sum += p.Weight
	}
	if sum != 95 {
		t.Fatalf("expected weight sum 95, got %d", sum)
	}
}
