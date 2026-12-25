package rooms

import (
	"encoding/json"
	"testing"
)

func TestMatchmakeAndSync(t *testing.T) {
	st := NewStore()

	// Alice queues for nim -> gets seat 1, waiting
	r1, seat1, err := st.Matchmake("nim", "alice")
	if err != nil || seat1 != 1 || r1.Status != StatusWaiting {
		t.Fatalf("alice matchmake unexpected: %+v seat=%d err=%v", r1, seat1, err)
	}

	// Bob queues for nim -> matches Alice's room, seat 2, playing
	r2, seat2, err := st.Matchmake("nim", "bob")
	if err != nil || seat2 != 2 || r2.Code != r1.Code || r2.Status != StatusPlaying {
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

func TestCreateAndJoinByCode(t *testing.T) {
	st := NewStore()

	r1, seat1, err := st.Create("lasso", "alice", "")
	if err != nil || seat1 != 1 || len(r1.Code) != 6 {
		t.Fatalf("create failed: %+v seat=%d err=%v", r1, seat1, err)
	}

	r2, seat2, err := st.Join("lasso", r1.Code, "bob")
	if err != nil || seat2 != 2 || r2.Status != StatusPlaying {
		t.Fatalf("join failed: %+v seat=%d err=%v", r2, seat2, err)
	}

	if _, _, err := st.Join("lasso", r1.Code, "charlie"); err != ErrRoomFull {
		t.Fatalf("expected ErrRoomFull, got %v", err)
	}

	st.Leave(r1.Code, "bob")
	r3, seat3, err := st.Get(r1.Code, "alice")
	if err != nil || seat3 != 1 || r3.Status != StatusWaiting {
		t.Fatalf("expected waiting after leave: %+v err=%v", r3, err)
	}
}
