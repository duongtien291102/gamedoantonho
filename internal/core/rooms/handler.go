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
	mux.HandleFunc("GET /api/rooms/open", h.guard.RequireAuth(h.handleListOpen))
	mux.HandleFunc("POST /api/rooms/matchmake", h.guard.RequireAuth(h.handleMatchmake))
	mux.HandleFunc("POST /api/rooms/create", h.guard.RequireAuth(h.handleCreate))
	mux.HandleFunc("POST /api/rooms/join", h.guard.RequireAuth(h.handleJoin))
	mux.HandleFunc("GET /api/rooms/{code}", h.guard.RequireAuth(h.handleGet))
	mux.HandleFunc("POST /api/rooms/{code}/bet", h.guard.RequireAuth(h.handleSetBet))
	mux.HandleFunc("POST /api/rooms/{code}/rps", h.guard.RequireAuth(h.handleRPS))
	mux.HandleFunc("POST /api/rooms/{code}/ready", h.guard.RequireAuth(h.handleReady))
	mux.HandleFunc("POST /api/rooms/{code}/finish", h.guard.RequireAuth(h.handleFinish))
	mux.HandleFunc("POST /api/rooms/{code}/rematch", h.guard.RequireAuth(h.handleRematch))
	mux.HandleFunc("POST /api/rooms/{code}/state", h.guard.RequireAuth(h.handleUpdateState))
	mux.HandleFunc("POST /api/rooms/{code}/leave", h.guard.RequireAuth(h.handleLeave))
}

func (h *Handler) handleListOpen(w http.ResponseWriter, r *http.Request) {
	gameID := r.URL.Query().Get("gameId")
	list := h.store.ListOpen(gameID)
	httpx.JSON(w, http.StatusOK, map[string]any{"rooms": list})
}

func (h *Handler) handleMatchmake(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID string `json:"gameId"`
		Bet    *int64 `json:"bet,omitempty"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	var (
		room Room
		seat int
		err  error
	)
	if req.Bet != nil {
		room, seat, err = h.store.Matchmake(req.GameID, username, *req.Bet)
	} else {
		room, seat, err = h.store.Matchmake(req.GameID, username)
	}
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
		Bet    int64  `json:"bet"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Create(req.GameID, username, req.Code, req.Bet)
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

func (h *Handler) handleSetBet(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var req struct {
		Bet int64 `json:"bet"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "mức cược không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.SetBet(code, username, req.Bet)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleRPS(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var req struct {
		Choice string `json:"choice"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "lựa chọn không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.SubmitRPS(r.Context(), code, username, req.Choice)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleReady(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.ReadyUp(r.Context(), code, username)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleFinish(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var req struct {
		WinnerSeat int `json:"winnerSeat"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.FinishRound(r.Context(), code, username, req.WinnerSeat)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleRematch(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.Rematch(code, username)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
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
