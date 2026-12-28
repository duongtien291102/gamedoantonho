package doantonho

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

type Handler struct {
	engine *Engine
	chat   *ChatHub
}

func NewHandler(engine *Engine, chat *ChatHub) *Handler {
	return &Handler{engine: engine, chat: chat}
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
			errors.Is(err, ErrTooManyBets) ||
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

func (h *Handler) handleStats(w http.ResponseWriter, r *http.Request) {
	playerID := auth.UsernameFromContext(r.Context())
	stats, err := h.engine.Stats(r.Context(), playerID)
	if err != nil {
		log.Printf("[doantonho] Stats error player=%s: %v", playerID, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải thống kê soi cầu lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, stats)
}

func (h *Handler) handleListChat(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{
		"messages": h.chat.List(),
	})
}

func (h *Handler) handlePostChat(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Message string `json:"message"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "nội dung không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	item, err := h.chat.Post(username, body.Message)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, item)
}

func (h *Handler) handleDeleteChat(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, "mã tin nhắn không hợp lệ")
		return
	}
	if !h.chat.Delete(id) {
		httpx.Error(w, http.StatusNotFound, "không tìm thấy tin nhắn")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "id": id})
}
