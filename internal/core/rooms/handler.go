package rooms

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

type Handler struct {
	store *Store
	guard *auth.Guard
	subMu sync.Mutex
	subs  map[string]map[chan struct{}]struct{}
}

func NewHandler(store *Store, guard *auth.Guard) *Handler {
	return &Handler{
		store: store,
		guard: guard,
		subs:  make(map[string]map[chan struct{}]struct{}),
	}
}

func (h *Handler) subscribe(code string) (chan struct{}, func()) {
	key := strings.ToUpper(strings.TrimSpace(code))
	ch := make(chan struct{}, 1)
	h.subMu.Lock()
	if h.subs[key] == nil {
		h.subs[key] = make(map[chan struct{}]struct{})
	}
	h.subs[key][ch] = struct{}{}
	h.subMu.Unlock()

	unsub := func() {
		h.subMu.Lock()
		if set, ok := h.subs[key]; ok {
			delete(set, ch)
			if len(set) == 0 {
				delete(h.subs, key)
			}
		}
		h.subMu.Unlock()
	}
	return ch, unsub
}

func (h *Handler) notifyRoom(code string) {
	key := strings.ToUpper(strings.TrimSpace(code))
	h.subMu.Lock()
	set := h.subs[key]
	for ch := range set {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
	h.subMu.Unlock()
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/rooms/open", h.guard.RequireAuth(h.handleListOpen))
	mux.HandleFunc("POST /api/rooms/matchmake", h.guard.RequireAuth(h.handleMatchmake))
	mux.HandleFunc("POST /api/rooms/create", h.guard.RequireAuth(h.handleCreate))
	mux.HandleFunc("POST /api/rooms/join", h.guard.RequireAuth(h.handleJoin))
	mux.HandleFunc("GET /api/rooms/{code}", h.guard.RequireAuth(h.handleGet))
	mux.HandleFunc("GET /api/rooms/{code}/stream", h.guard.RequireAuth(h.handleStream))
	mux.HandleFunc("POST /api/rooms/{code}/bet", h.guard.RequireAuth(h.handleSetBet))
	mux.HandleFunc("POST /api/rooms/{code}/start", h.guard.RequireAuth(h.handleStartSetup))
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
		GameID     string `json:"gameId"`
		Bet        *int64 `json:"bet,omitempty"`
		MaxPlayers int    `json:"maxPlayers,omitempty"`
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
		room, seat, err = h.store.MatchmakeWithOptions(req.GameID, username, *req.Bet, true, req.MaxPlayers)
	} else {
		room, seat, err = h.store.MatchmakeWithOptions(req.GameID, username, 0, false, req.MaxPlayers)
	}
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	h.notifyRoom(room.Code)
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleCreate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GameID     string `json:"gameId"`
		Code       string `json:"code"`
		Bet        int64  `json:"bet"`
		MaxPlayers int    `json:"maxPlayers,omitempty"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu không hợp lệ")
		return
	}
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.CreateWithOptions(req.GameID, username, req.Code, req.Bet, req.MaxPlayers)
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
	h.notifyRoom(room.Code)
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleStream(w http.ResponseWriter, r *http.Request) {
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
	flusher, ok := w.(http.Flusher)
	if !ok {
		httpx.Error(w, http.StatusInternalServerError, "streaming not supported")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	sendSnapshot := func(rm Room, st int) bool {
		b, err := json.Marshal(map[string]any{"room": rm, "seat": st})
		if err != nil {
			return false
		}
		if _, err := fmt.Fprintf(w, "data: %s\n\n", b); err != nil {
			return false
		}
		flusher.Flush()
		return true
	}

	if !sendSnapshot(room, seat) {
		return
	}

	ch, unsub := h.subscribe(code)
	defer unsub()

	keepalive := time.NewTicker(20 * time.Second)
	defer keepalive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-ch:
			rm, st, err := h.store.Get(code, username)
			if err != nil {
				_, _ = fmt.Fprint(w, "event: closed\ndata: {}\n\n")
				flusher.Flush()
				return
			}
			if !sendSnapshot(rm, st) {
				return
			}
		case <-keepalive.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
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
	h.notifyRoom(room.Code)
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleStartSetup(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	room, seat, err := h.store.StartSetup(code, username)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, ErrRoomNotFound) {
			status = http.StatusNotFound
		} else if errors.Is(err, ErrNotInRoom) || errors.Is(err, ErrNotHost) {
			status = http.StatusForbidden
		}
		httpx.Error(w, status, err.Error())
		return
	}
	h.notifyRoom(room.Code)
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
	h.notifyRoom(room.Code)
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
	h.notifyRoom(room.Code)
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
	h.notifyRoom(room.Code)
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
	h.notifyRoom(room.Code)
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
	h.notifyRoom(room.Code)
	httpx.JSON(w, http.StatusOK, map[string]any{"room": room, "seat": seat})
}

func (h *Handler) handleLeave(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	username := auth.UsernameFromContext(r.Context())
	h.store.Leave(code, username)
	h.notifyRoom(code)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
