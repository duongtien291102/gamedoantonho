package rooms

import "testing"

func TestCardTableHiddenHandsAndTurnSecurity(t *testing.T) {
	tbl, err := DealCardTable("tien-len-nam", []string{"u1", "u2", "u3", "u4"}, 13)
	if err != nil {
		t.Fatalf("deal failed: %v", err)
	}
	if len(tbl.Hands[0]) != 13 || len(tbl.Hands[3]) != 13 {
		t.Fatalf("expected 13 cards per player")
	}

	view0 := tbl.PublicView(0)
	if len(view0.Seats[0].Hand) != 13 {
		t.Fatalf("viewer 0 should see own 13 cards")
	}
	for i := 1; i < 4; i++ {
		if len(view0.Seats[i].Hand) != 0 {
			t.Fatalf("SECURITY: viewer 0 leaked seat %d cards", i)
		}
		if view0.Seats[i].CardCount != 13 {
			t.Fatalf("expected cardCount=13 for seat %d", i)
		}
	}

	// Reject out-of-turn play
	if _, err := tbl.ConsumeCards(1, []int{tbl.Hands[1][0].ID}); err == nil {
		t.Fatalf("expected out-of-turn play to fail")
	}
	// Reject spoofing another player's card
	if _, err := tbl.ConsumeCards(0, []int{tbl.Hands[1][0].ID}); err == nil {
		t.Fatalf("expected spoofed card id to fail")
	}
	// Reject passing on free lead
	if err := tbl.Pass(0); err == nil {
		t.Fatalf("expected free-lead pass to fail")
	}

	// Valid play by seat 0 advances turn to seat 1
	firstID := tbl.Hands[0][0].ID
	if _, err := tbl.ConsumeCards(0, []int{firstID}); err != nil {
		t.Fatalf("valid play failed: %v", err)
	}
	if tbl.TurnSeat != 1 || len(tbl.Hands[0]) != 12 || len(tbl.CenterCards) != 1 {
		t.Fatalf("unexpected state after seat 0 play: turn=%d hand0=%d", tbl.TurnSeat, len(tbl.Hands[0]))
	}
	// Seats 1, 2, 3 pass -> trick resets and returns free lead to seat 0
	for _, s := range []int{1, 2, 3} {
		if err := tbl.Pass(s); err != nil {
			t.Fatalf("pass seat %d failed: %v", s, err)
		}
	}
	if tbl.TurnSeat != 0 || tbl.OwnerSeat != -1 || len(tbl.CenterCards) != 0 {
		t.Fatalf("expected trick reset back to seat 0 free lead, got turn=%d owner=%d center=%d", tbl.TurnSeat, tbl.OwnerSeat, len(tbl.CenterCards))
	}
}
