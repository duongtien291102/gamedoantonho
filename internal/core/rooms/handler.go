package rooms

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store *Store
	guard *auth.Guard
}

func NewHandler(store *Store, guard *auth.Guard) *Handler {
	return &Handler{store: store, guard: guard}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/rooms/matchmake", h.guard.RequireAuth(h.handleMatchmake))
	mux.HandleFunc("POST /api/rooms/create", h.guard.RequireAuth(h.handleCreate))
	mux.HandleFunc("POST /api/rooms/join", h.guard.RequireAuth(h.handleJoin))
	mux.HandleFunc("GET /api/rooms/{code}", h.guard.RequireAuth(h.handleGet))
	mux.HandleFunc("POST /api/rooms/{code}/state", h.guard.RequireAuth(h.handleUpdateState))
	mux.HandleFunc("POST /api/rooms/{code}/leave", h.guard.RequireAuth(h.handleLeave))
}

func (h *Handler) handleMatchmake(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID string `json:"gameId"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Matchmake(req.GameID, username)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleCreate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID string `json:"gameId"`
		Code   string `json:"code"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Create(req.GameID, username, req.Code)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleJoin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID string `json:"gameId"`
		Code   string `json:"code"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Join(req.GameID, req.Code, username)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, ErrRoomNotFound) {
			status = http.StatusNotFound
		} else if errors.Is(err, ErrRoomFull) {
			status = http.StatusConflict
		}
		httpx.Error(w, status, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleGet(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Get(code, username)
	if err != nil {
		status := http.StatusNotFound
		if errors.Is(err, ErrNotInRoom) {
			status = http.StatusForbidden
		}
		httpx.Error(w, status, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleUpdateState(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var req struct {
		Version int64           `json:"version"`
		State   json.RawMessage `json:"state"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu trạng thái không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.UpdateState(code, username, req.Version, req.State)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, ErrRoomNotFound) {
			status = http.StatusNotFound
		} else if errors.Is(err, ErrNotInRoom) {
			status = http.StatusForbidden
		} else if errors.Is(err, ErrVersionConflict) {
			httpx.JSON(w, http.StatusConflict, map[string]any{
				"error": err.Error(),
				"room":  room,
				"seat":  seat,
			})
			return
		}
		httpx.Error(w, status, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleLeave(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	h.store.Leave(code, username)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
