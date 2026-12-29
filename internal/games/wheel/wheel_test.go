package wheel

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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

func TestTuviHTTPClientIdempotency(t *testing.T) {
	var gotSecret, gotIdem, gotUser, gotSpin string
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		gotSecret = r.Header.Get("X-Wheel-Secret")
		gotIdem = r.Header.Get("X-Idempotency-Key")
		var body struct {
			Username string `json:"username"`
			SpinID   string `json:"spinId"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		gotUser = body.Username
		gotSpin = body.SpinID
		if calls == 1 {
			w.WriteHeader(http.StatusCreated)
		} else {
			w.WriteHeader(http.StatusOK)
		}
		_ = json.NewEncoder(w).Encode(map[string]string{
			"code":      "TUVI-ABCD-EFGH",
			"expiresAt": "2027-03-29T02:13:50.000Z",
			"url":       "https://tuvi.hoangvien.io.vn/account#redeem-gift-code",
		})
	}))
	defer srv.Close()

	client := NewTuviHTTPClient(srv.URL, "super-secret")
	res1, err := client.IssueCode(context.Background(), "alice", "hv-2026-12-29-SPIN-123456")
	if err != nil || res1.Code != "TUVI-ABCD-EFGH" {
		t.Fatalf("unexpected res1=%+v err=%v", res1, err)
	}
	if gotSecret != "super-secret" || gotIdem != "hv-2026-12-29-SPIN-123456" || gotUser != "alice" || gotSpin != "hv-2026-12-29-SPIN-123456" {
		t.Fatalf("unexpected headers/body secret=%q idem=%q user=%q spin=%q", gotSecret, gotIdem, gotUser, gotSpin)
	}

	res2, err := client.IssueCode(context.Background(), "alice", "hv-2026-12-29-SPIN-123456")
	if err != nil || res2.Code != "TUVI-ABCD-EFGH" {
		t.Fatalf("expected 200 idempotent replay, got res2=%+v err=%v", res2, err)
	}
}
