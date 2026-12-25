package auth

import (
	"context"
	"net/http"
	"strings"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type ctxKey string

const claimsCtxKey ctxKey = "auth_claims"

func ClaimsFromContext(ctx context.Context) (Claims, bool) {
	c, ok := ctx.Value(claimsCtxKey).(Claims)
	return c, ok
}

func UsernameFromContext(ctx context.Context) string {
	if c, ok := ClaimsFromContext(ctx); ok {
		return c.Username
	}
	return ""
}

type Guard struct {
	tokens *TokenManager
}

func NewGuard(tokens *TokenManager) *Guard {
	return &Guard{tokens: tokens}
}

func (g *Guard) RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		claims, err := g.extractClaims(r)
		if err != nil {
			httpx.Error(w, http.StatusUnauthorized, "vui lòng đăng nhập để tiếp tục")
			return
		}
		ctx := context.WithValue(r.Context(), claimsCtxKey, claims)
		next(w, r.WithContext(ctx))
	}
}

func (g *Guard) RequireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return g.RequireAuth(func(w http.ResponseWriter, r *http.Request) {
		claims, ok := ClaimsFromContext(r.Context())
		if !ok || claims.Role != RoleAdmin {
			httpx.Error(w, http.StatusForbidden, "chỉ tài khoản admin mới có quyền thực hiện")
			return
		}
		next(w, r)
	})
}

func (g *Guard) extractClaims(r *http.Request) (Claims, error) {
	if c, err := r.Cookie(CookieName); err == nil && c.Value != "" {
		return g.tokens.Verify(c.Value)
	}
	if authz := r.Header.Get("Authorization"); strings.HasPrefix(authz, "Bearer ") {
		return g.tokens.Verify(strings.TrimPrefix(authz, "Bearer "))
	}
	return Claims{}, ErrUnauthorized
}
