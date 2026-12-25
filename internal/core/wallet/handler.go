package wallet

import (
	"log"
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store       Store
	requireAuth func(http.HandlerFunc) http.HandlerFunc
	getUsername func(*http.Request) string
}

func NewHandler(
	store Store,
	requireAuth func(http.HandlerFunc) http.HandlerFunc,
	getUsername func(*http.Request) string,
) *Handler {
	return &Handler{
		store:       store,
		requireAuth: requireAuth,
		getUsername: getUsername,
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/wallet", h.requireAuth(h.getBalance))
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
