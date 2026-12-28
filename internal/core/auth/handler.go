package auth

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

type credentialsRequest struct {
	Username        string `json:"username"`
	Password        string `json:"password"`
	ConsentAccepted bool   `json:"consentAccepted"`
	InviteCode      string `json:"inviteCode"`
}

type Handler struct {
	store      Store
	wallet     wallet.Store
	tokens     *TokenManager
	guard      *Guard
	inviteCode string
}

func NewHandler(store Store, w wallet.Store, tokens *TokenManager, guard *Guard) *Handler {
	return &Handler{
		store:  store,
		wallet: w,
		tokens: tokens,
		guard:  guard,
	}
}

func (h *Handler) SetInviteCode(code string) {
	h.inviteCode = strings.TrimSpace(code)
}

func isHTTPSRequest(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/config", h.handleConfig)
	mux.HandleFunc("POST /api/auth/register", h.handleRegister)
	mux.HandleFunc("POST /api/auth/login", h.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", h.handleLogout)
	mux.HandleFunc("GET /api/auth/me", h.guard.RequireAuth(h.handleMe))
	mux.HandleFunc("POST /api/auth/change-password", h.guard.RequireAuth(h.handleChangePassword))
	mux.HandleFunc("DELETE /api/auth/me", h.guard.RequireAuth(h.handleDeleteMe))
}

func (h *Handler) handleConfig(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]bool{
		"inviteRequired": h.inviteCode != "",
	})
}

func (h *Handler) handleRegister(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}
	if !req.ConsentAccepted {
		httpx.Error(w, http.StatusBadRequest, ErrConsentRequired.Error())
		return
	}
	if h.inviteCode != "" && strings.TrimSpace(req.InviteCode) != h.inviteCode {
		httpx.Error(w, http.StatusForbidden, ErrInvalidInviteCode.Error())
		return
	}

	user, err := h.store.CreateUserWithConsent(r.Context(), req.Username, req.Password, RolePlayer, CurrentConsentVersion)
	if err != nil {
		if errors.Is(err, ErrInvalidUsername) || errors.Is(err, ErrInvalidPassword) {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		if errors.Is(err, ErrUserExists) {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		log.Printf("[auth] register error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đăng ký lúc này")
		return
	}

	bal, _ := h.wallet.Balance(r.Context(), user.Username)
	h.issueSession(w, r, user, bal)
}

func (h *Handler) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req credentialsRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}

	user, err := h.store.Authenticate(r.Context(), req.Username, req.Password)
	if err != nil {
		if errors.Is(err, ErrInvalidCreds) {
			httpx.Error(w, http.StatusUnauthorized, err.Error())
			return
		}
		log.Printf("[auth] login error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đăng nhập lúc này")
		return
	}

	bal, _ := h.wallet.Balance(r.Context(), user.Username)
	h.issueSession(w, r, user, bal)
}

func (h *Handler) handleLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   isHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
	})
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) handleMe(w http.ResponseWriter, r *http.Request) {
	claims, _ := ClaimsFromContext(r.Context())
	bal, err := h.wallet.Balance(r.Context(), claims.Username)
	if err != nil {
		log.Printf("[auth] me balance error user=%s: %v", claims.Username, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đọc số dư")
		return
	}
	resp := map[string]any{
		"username": claims.Username,
		"role":     claims.Role,
		"balance":  bal,
	}
	if user, err := h.store.FindByUsername(r.Context(), claims.Username); err == nil {
		resp["createdAt"] = user.CreatedAt
		resp["consentAccepted"] = user.ConsentAccepted
		if user.ConsentAt != nil {
			resp["consentAt"] = user.ConsentAt
		}
		if user.ConsentVersion != "" {
			resp["consentVersion"] = user.ConsentVersion
		}
	}
	httpx.JSON(w, http.StatusOK, resp)
}

func (h *Handler) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	claims, _ := ClaimsFromContext(r.Context())
	var req struct {
		OldPassword string `json:"oldPassword"`
		NewPassword string `json:"newPassword"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}
	if _, err := h.store.Authenticate(r.Context(), claims.Username, req.OldPassword); err != nil {
		if errors.Is(err, ErrInvalidCreds) {
			httpx.Error(w, http.StatusBadRequest, ErrWrongOldPassword.Error())
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "không thể xác thực mật khẩu cũ")
		return
	}
	if err := h.store.UpdatePassword(r.Context(), claims.Username, req.NewPassword); err != nil {
		if errors.Is(err, ErrInvalidPassword) {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "không thể đổi mật khẩu lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) handleDeleteMe(w http.ResponseWriter, r *http.Request) {
	claims, _ := ClaimsFromContext(r.Context())
	if claims.Role == RoleAdmin {
		httpx.Error(w, http.StatusForbidden, ErrCannotDeleteAdmin.Error())
		return
	}
	if err := h.store.DeleteUser(r.Context(), claims.Username); err != nil {
		if errors.Is(err, ErrCannotDeleteAdmin) {
			httpx.Error(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, ErrUserNotFound) {
			httpx.Error(w, http.StatusNotFound, err.Error())
			return
		}
		log.Printf("[auth] delete account error user=%s: %v", claims.Username, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể xóa tài khoản lúc này")
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   isHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
	})
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) issueSession(w http.ResponseWriter, r *http.Request, user User, balance int64) {
	token, err := h.tokens.Sign(user.Username, user.Role)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể tạo phiên đăng nhập")
		return
	}

	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(TokenTTL.Seconds()),
		HttpOnly: true,
		Secure:   isHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
	})

	httpx.JSON(w, http.StatusOK, map[string]any{
		"username": user.Username,
		"role":     user.Role,
		"balance":  balance,
	})
}
