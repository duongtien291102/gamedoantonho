package doantonho

import (
	"errors"
	"log"
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

type Handler struct {
	engine *Engine
}

func NewHandler(engine *Engine) *Handler {
	return &Handler{engine: engine}
}

func (h *Handler) handlePlay(w http.ResponseWriter, r *http.Request) {
	var req PlayRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}

	playerID := auth.UsernameFromContext(r.Context())
	res, err := h.engine.Play(r.Context(), playerID, req)
	if err != nil {
		if errors.Is(err, ErrInvalidChoice) ||
			errors.Is(err, wallet.ErrInvalidAmount) ||
			errors.Is(err, wallet.ErrInsufficientBalance) {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		log.Printf("[doantonho] Play error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể xử lý ván chơi lúc này")
		return
	}

	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) handleHistory(w http.ResponseWriter, r *http.Request) {
	playerID := auth.UsernameFromContext(r.Context())
	items, err := h.engine.History(r.Context(), playerID)
	if err != nil {
		log.Printf("[doantonho] History error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải lịch sử lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"history": items,
	})
}
