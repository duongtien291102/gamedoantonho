package wallet

import (
	"log"
	"net/http"
	"strings"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store       Store
	txs         TxStore
	requests    RequestStore
	requireAuth func(http.HandlerFunc) http.HandlerFunc
	getUsername func(*http.Request) string
	getRole     func(*http.Request) string
}

func NewHandler(
	store Store,
	txs TxStore,
	requests RequestStore,
	requireAuth func(http.HandlerFunc) http.HandlerFunc,
	getUsername func(*http.Request) string,
	getRole func(*http.Request) string,
) *Handler {
	return &Handler{
		store:       store,
		txs:         txs,
		requests:    requests,
		requireAuth: requireAuth,
		getUsername: getUsername,
		getRole:     getRole,
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/wallet", h.requireAuth(h.getBalance))
	mux.HandleFunc("POST /api/wallet/request-topup", h.requireAuth(h.requestTopup))
	mux.HandleFunc("GET /api/leaderboard", h.requireAuth(h.getLeaderboard))
	mux.HandleFunc("GET /api/profile", h.requireAuth(h.getProfile))
}

func (h *Handler) getBalance(w http.ResponseWriter, r *http.Request) {
	playerID := h.getUsername(r)
	bal, err := h.store.Balance(r.Context(), playerID)
	if err != nil {
		log.Printf("[wallet] Balance error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đọc số dư lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"username": playerID,
		"balance":  bal,
	})
}

func (h *Handler) getLeaderboard(w http.ResponseWriter, r *http.Request) {
	entries, err := h.store.TopBalances(r.Context(), 20)
	if err != nil {
		log.Printf("[wallet] TopBalances error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải bảng xếp hạng lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"leaderboard": entries})
}

func (h *Handler) getProfile(w http.ResponseWriter, r *http.Request) {
	username := h.getUsername(r)
	bal, err := h.store.Balance(r.Context(), username)
	if err != nil {
		log.Printf("[wallet] profile balance error user=%s: %v", username, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đọc hồ sơ lúc này")
		return
	}
	txs, _ := h.txs.ListByTarget(r.Context(), username, 20)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"username":     username,
		"role":         h.getRole(r),
		"balance":      bal,
		"transactions": txs,
	})
}

func (h *Handler) requestTopup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Amount int64  `json:"amount"`
		Note   string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}
	if body.Amount <= 0 || body.Amount > 1_000_000_000 {
		httpx.Error(w, http.StatusBadRequest, "số xu yêu cầu phải lớn hơn 0 và nhỏ hơn 1.000.000.000")
		return
	}
	note := strings.TrimSpace(body.Note)
	if len(note) > 200 {
		note = note[:200]
	}

	req, err := h.requests.Create(r.Context(), TopupRequest{
		Username: h.getUsername(r),
		Amount:   body.Amount,
		Note:     note,
	})
	if err != nil {
		log.Printf("[wallet] requestTopup error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể gửi yêu cầu cấp xu lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, req)
}
