package stats

import (
	"net/http"
	"strings"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store Store
	guard *auth.Guard
}

func NewHandler(store Store, guard *auth.Guard) *Handler {
	return &Handler{store: store, guard: guard}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/stats/record", h.guard.RequireAuth(h.handleRecord))
	mux.HandleFunc("GET /api/stats/me", h.guard.RequireAuth(h.handleMe))
	mux.HandleFunc("GET /api/stats/leaderboard", h.guard.RequireAuth(h.handleLeaderboard))
}

func (h *Handler) handleRecord(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID string `json:"gameId"`
		Result string `json:"result"`
		Score  int64  `json:"score"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	gameID := strings.ToLower(strings.TrimSpace(req.GameID))
	result := strings.ToLower(strings.TrimSpace(req.Result))
	if gameID == "" || len(gameID) > 40 {
		httpx.Error(w, http.StatusBadRequest, "mã game không hợp lệ")
		return
	}
	if result != "win" && result != "loss" && result != "draw" {
		httpx.Error(w, http.StatusBadRequest, "kết quả phải là win, loss hoặc draw")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	entry, err := h.store.Record(r.Context(), username, gameID, result, req.Score)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể lưu thành tích")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"entry": entry})
}

func (h *Handler) handleMe(w http.ResponseWriter, r *http.Request) {
	username := auth.UsernameFromContext(r.Context())
	list, err := h.store.ListByUser(r.Context(), username)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể tải thành tích")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"stats": list})
}

func (h *Handler) handleLeaderboard(w http.ResponseWriter, r *http.Request) {
	gameID := r.URL.Query().Get("gameId")
	list, err := h.store.Leaderboard(r.Context(), gameID, 20)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể tải bảng xếp hạng")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"leaderboard": list})
}
