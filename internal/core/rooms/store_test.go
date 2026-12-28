package rooms

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

func TestMatchmakeAndSync(t *testing.T) {
	st := NewStore()

	// Alice queues for nim -> gets seat 1, waiting
	r1, seat1, err := st.Matchmake("nim", "alice")
	if err != nil || seat1 != 1 || r1.Status != StatusWaiting {
		t.Fatalf("alice matchmake unexpected: %+v seat=%d err=%v", r1, seat1, err)
	}

	// Bob queues for nim -> matches Alice's room, seat 2, setup
	r2, seat2, err := st.Matchmake("nim", "bob")
	if err != nil || seat2 != 2 || r2.Code != r1.Code || r2.Status != StatusPlaying || r2.Phase != PhaseSetup {
		t.Fatalf("bob matchmake unexpected: %+v seat=%d err=%v", r2, seat2, err)
	}

	// Update state with version check
	payload := json.RawMessage(`{"turn":2}`)
	updated, _, err := st.UpdateState(r2.Code, "alice", r2.Version, payload)
	if err != nil || updated.Version != r2.Version+1 {
		t.Fatalf("update state failed: %+v err=%v", updated, err)
	}

	// Stale version fails with ErrVersionConflict
	if _, _, err := st.UpdateState(r2.Code, "bob", r2.Version, payload); err != ErrVersionConflict {
		t.Fatalf("expected ErrVersionConflict, got %v", err)
	}
}

func TestBetRPSEscrowAndLoserFirstRematch(t *testing.T) {
	ctx := context.Background()
	w := wallet.NewMemoryStore(5000)
	txs := wallet.NewMemoryTxStore()
	st := NewStoreWithWallet(w, txs)

	r1, _, err := st.Create("nim", "alice", "")
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	if _, _, err := st.Join("nim", r1.Code, "bob"); err != nil {
		t.Fatalf("join failed: %v", err)
	}

	// Set bet = 1000
	if _, _, err := st.SetBet(r1.Code, "alice", 1000); err != nil {
		t.Fatalf("set bet failed: %v", err)
	}

	// RPS draw then Alice wins (rock vs scissors -> seat 1)
	if _, _, err := st.SubmitRPS(ctx, r1.Code, "alice", "rock"); err != nil {
		t.Fatalf("rps1: %v", err)
	}
	drawRoom, _, err := st.SubmitRPS(ctx, r1.Code, "bob", "rock")
	if err != nil || drawRoom.FirstSeat != 0 {
		t.Fatalf("expected RPS draw reset, got %+v err=%v", drawRoom, err)
	}

	if _, _, err := st.SubmitRPS(ctx, r1.Code, "alice", "rock"); err != nil {
		t.Fatalf("rps2: %v", err)
	}
	decided, _, err := st.SubmitRPS(ctx, r1.Code, "bob", "scissors")
	if err != nil || decided.FirstSeat != 1 {
		t.Fatalf("expected alice (seat 1) to go first, got %+v err=%v", decided, err)
	}

	// Both ready -> escrows 1000 from each
	if _, _, err := st.ReadyUp(ctx, r1.Code, "alice"); err != nil {
		t.Fatalf("alice ready: %v", err)
	}
	started, _, err := st.ReadyUp(ctx, r1.Code, "bob")
	if err != nil || started.Phase != PhasePlaying || started.RoundNum != 1 {
		t.Fatalf("expected playing phase, got %+v err=%v", started, err)
	}

	balA, _ := w.Balance(ctx, "alice")
	balB, _ := w.Balance(ctx, "bob")
	if balA != 4000 || balB != 4000 {
		t.Fatalf("expected balances 4000/4000 after bet, got %d/%d", balA, balB)
	}

	// Alice (seat 1) wins round 1 -> gets 2000 (total 6000); Bob is loser
	fin, _, err := st.FinishRound(ctx, r1.Code, "alice", 1)
	if err != nil || fin.Phase != PhaseFinished || fin.LastLoserSeat != 2 {
		t.Fatalf("expected finished with lastLoser=2, got %+v err=%v", fin, err)
	}
	balA, _ = w.Balance(ctx, "alice")
	if balA != 6000 {
		t.Fatalf("expected alice balance 6000, got %d", balA)
	}

	// Rematch -> loser (seat 2, bob) goes first automatically!
	rem, _, err := st.Rematch(r1.Code, "bob")
	if err != nil || rem.Phase != PhaseSetup || rem.FirstSeat != 2 {
		t.Fatalf("expected rematch firstSeat=2, got %+v err=%v", rem, err)
	}
}
