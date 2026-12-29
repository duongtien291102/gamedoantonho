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
	if err != nil || seat1 != 1 || r1.Status != StatusWaiting || r1.MaxPlayers != 2 || r1.PlayerCount != 1 {
		t.Fatalf("alice matchmake unexpected: %+v seat=%d err=%v", r1, seat1, err)
	}

	// Bob queues for nim -> matches Alice's room, seat 2, setup
	r2, seat2, err := st.Matchmake("nim", "bob")
	if err != nil || seat2 != 2 || r2.Code != r1.Code || r2.Status != StatusPlaying || r2.Phase != PhaseSetup || r2.PlayerCount != 2 {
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

func TestMultiPlayer3And4RoomFlowAndRollback(t *testing.T) {
	ctx := context.Background()
	w := wallet.NewMemoryStore(3000)
	txs := wallet.NewMemoryTxStore()
	st := NewStoreWithWallet(w, txs)

	// Create 4-player room
	r, s1, err := st.CreateWithOptions("poker", "p1", "", 1000, 4)
	if err != nil || s1 != 1 || r.MaxPlayers != 4 || r.PlayerCount != 1 {
		t.Fatalf("create 4p failed: %+v seat=%d err=%v", r, s1, err)
	}
	if _, s2, err := st.Join("poker", r.Code, "p2"); err != nil || s2 != 2 {
		t.Fatalf("p2 join failed: seat=%d err=%v", s2, err)
	}
	// Still waiting until 4 players OR host starts setup early
	if _, _, err := st.StartSetup(r.Code, "p2"); err != ErrNotHost {
		t.Fatalf("expected ErrNotHost for non-host StartSetup, got %v", err)
	}

	// Join p3 & p4 -> auto enters setup
	if _, s3, err := st.Join("poker", r.Code, "p3"); err != nil || s3 != 3 {
		t.Fatalf("p3 join failed: seat=%d err=%v", s3, err)
	}
	r4, s4, err := st.Join("poker", r.Code, "p4")
	if err != nil || s4 != 4 || r4.Phase != PhaseSetup || r4.PlayerCount != 4 {
		t.Fatalf("p4 join should enter setup: %+v seat=%d err=%v", r4, s4, err)
	}
	// 5th player rejected
	if _, _, err := st.Join("poker", r.Code, "p5"); err != ErrRoomFull {
		t.Fatalf("expected ErrRoomFull for 5th player, got %v", err)
	}

	// Make p4 broke -> escrow must rollback p1, p2, p3 cleanly!
	if _, err := w.Debit(ctx, "p4", 2500); err != nil {
		t.Fatalf("drain p4 failed: %v", err)
	}
	_, _, _ = st.ReadyUp(ctx, r.Code, "p1")
	_, _, _ = st.ReadyUp(ctx, r.Code, "p2")
	_, _, _ = st.ReadyUp(ctx, r.Code, "p3")
	if _, _, err := st.ReadyUp(ctx, r.Code, "p4"); err == nil {
		t.Fatalf("expected insufficient balance error for p4")
	}
	for _, name := range []string{"p1", "p2", "p3"} {
		bal, _ := w.Balance(ctx, name)
		if bal != 3000 {
			t.Fatalf("expected rollback for %s to 3000, got %d", name, bal)
		}
	}

	// Top up p4 and start cleanly
	_, _ = w.Credit(ctx, "p4", 2500)
	started, _, err := st.ReadyUp(ctx, r.Code, "p4")
	if err != nil || started.Phase != PhasePlaying || started.FirstSeat < 1 || started.FirstSeat > 4 {
		t.Fatalf("expected 4p playing phase, got %+v err=%v", started, err)
	}

	// Finish with p3 winning -> gets 4000 pot (2000 + 4000 = 6000)
	fin, _, err := st.FinishRound(ctx, r.Code, "p1", 3)
	if err != nil || fin.Phase != PhaseFinished || fin.LastLoserSeat != 4 {
		t.Fatalf("expected finished with lastLoser=4, got %+v err=%v", fin, err)
	}
	bal3, _ := w.Balance(ctx, "p3")
	if bal3 != 6000 {
		t.Fatalf("expected p3 balance 6000, got %d", bal3)
	}

	// p1 leaves -> remaining players compacted (p2 becomes host, p3, p4)
	st.Leave(r.Code, "p1")
	after, newSeat, err := st.Get(r.Code, "p2")
	if err != nil || newSeat != 1 || after.PlayerCount != 3 || after.Phase != PhaseSetup {
		t.Fatalf("expected compacted 3p room with p2 as host, got %+v seat=%d err=%v", after, newSeat, err)
	}
}
