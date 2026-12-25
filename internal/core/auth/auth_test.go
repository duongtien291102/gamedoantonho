package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestTokenSignAndVerify(t *testing.T) {
	tm := NewTokenManager("test-secret")
	tok, err := tm.Sign("admin", RoleAdmin)
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}

	claims, err := tm.Verify(tok)
	if err != nil {
		t.Fatalf("verify failed: %v", err)
	}
	if claims.Username != "admin" || claims.Role != RoleAdmin {
		t.Fatalf("unexpected claims: %+v", claims)
	}

	if _, err := tm.Verify(tok + "tampered"); err == nil {
		t.Fatal("expected error for tampered token")
	}
}

func TestEnsureAdminAndRequireAdminRBAC(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore()
	if err := store.EnsureAdmin(ctx, "admin", "123456"); err != nil {
		t.Fatalf("EnsureAdmin failed: %v", err)
	}
	if _, err := store.Authenticate(ctx, "admin", "123456"); err != nil {
		t.Fatalf("admin auth failed: %v", err)
	}
	if _, err := store.Authenticate(ctx, "admin", "wrong"); err == nil {
		t.Fatal("expected auth failure for wrong password")
	}

	tm := NewTokenManager("test-secret")
	guard := NewGuard(tm)
	protected := guard.RequireAdmin(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	// Player token must be rejected with 403 Forbidden
	playerTok, _ := tm.Sign("alice", RolePlayer)
	req := httptest.NewRequest(http.MethodPost, "/api/admin/topup", nil)
	req.Header.Set("Authorization", "Bearer "+playerTok)
	rec := httptest.NewRecorder()
	protected(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for player, got %d", rec.Code)
	}

	// Admin token must succeed with 200 OK
	adminTok, _ := tm.Sign("admin", RoleAdmin)
	req2 := httptest.NewRequest(http.MethodPost, "/api/admin/topup", nil)
	req2.Header.Set("Authorization", "Bearer "+adminTok)
	rec2 := httptest.NewRecorder()
	protected(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin, got %d", rec2.Code)
	}
}
