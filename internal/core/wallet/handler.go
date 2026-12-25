package wallet

import (
	"log"
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store Store
}

func NewHandler(store Store) *Handler {
	return &Handler{store: store}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/wallet", h.getBalance)
	mux.HandleFunc("POST /api/wallet/reset", h.resetBalance)
}

func (h *Handler) getBalance(w http.ResponseWriter, r *http.Request) {
	playerID := httpx.PlayerID(r)
	bal, err := h.store.Balance(r.Context(), playerID)
	if err != nil {
		log.Printf("[wallet] Balance error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể đọc số dư lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"playerId": playerID,
		"balance":  bal,
	})
}

func (h *Handler) resetBalance(w http.ResponseWriter, r *http.Request) {
	playerID := httpx.PlayerID(r)
	bal, err := h.store.Reset(r.Context(), playerID)
	if err != nil {
		log.Printf("[wallet] Reset error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể reset số dư lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"playerId": playerID,
		"balance":  bal,
	})
}
