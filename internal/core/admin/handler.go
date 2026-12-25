package admin

import (
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

type topupRequest struct {
	Username string `json:"username"`
	Amount   int64  `json:"amount"`
	Note     string `json:"note"`
}

type userSummary struct {
	Username  string    `json:"username"`
	Role      auth.Role `json:"role"`
	Balance   int64     `json:"balance"`
	CreatedAt time.Time `json:"createdAt"`
}

type Handler struct {
	users    auth.Store
	wallet   wallet.Store
	txs      wallet.TxStore
	requests wallet.RequestStore
	guard    *auth.Guard
}

func NewHandler(users auth.Store, w wallet.Store, txs wallet.TxStore, requests wallet.RequestStore, guard *auth.Guard) *Handler {
	return &Handler{
		users:    users,
		wallet:   w,
		txs:      txs,
		requests: requests,
		guard:    guard,
	}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/admin/users", h.guard.RequireAdmin(h.handleListUsers))
	mux.HandleFunc("POST /api/admin/topup", h.guard.RequireAdmin(h.handleTopup))
	mux.HandleFunc("GET /api/admin/transactions", h.guard.RequireAdmin(h.handleTransactions))
	mux.HandleFunc("GET /api/admin/requests", h.guard.RequireAdmin(h.handleListRequests))
	mux.HandleFunc("POST /api/admin/requests/{id}/approve", h.guard.RequireAdmin(h.handleApproveRequest))
}

func (h *Handler) handleListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.users.ListUsers(r.Context())
	if err != nil {
		log.Printf("[admin] list users error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải danh sách người chơi")
		return
	}

	out := make([]userSummary, 0, len(users))
	for _, u := range users {
		bal, _ := h.wallet.Balance(r.Context(), u.Username)
		out = append(out, userSummary{
			Username:  u.Username,
			Role:      u.Role,
			Balance:   bal,
			CreatedAt: u.CreatedAt,
		})
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"users": out})
}

func (h *Handler) handleTopup(w http.ResponseWriter, r *http.Request) {
	var req topupRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "dữ liệu gửi lên không hợp lệ")
		return
	}

	target := auth.NormalizeUsername(req.Username)
	if target == "" {
		httpx.Error(w, http.StatusBadRequest, "vui lòng nhập tên tài khoản người chơi")
		return
	}
	if req.Amount <= 0 || req.Amount > 1_000_000_000 {
		httpx.Error(w, http.StatusBadRequest, "số xu nạp phải lớn hơn 0 và nhỏ hơn 1.000.000.000")
		return
	}

	if _, err := h.users.FindByUsername(r.Context(), target); err != nil {
		if errors.Is(err, auth.ErrUserNotFound) {
			httpx.Error(w, http.StatusNotFound, "không tìm thấy người chơi này")
			return
		}
		log.Printf("[admin] find user error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể kiểm tra người chơi")
		return
	}

	newBal, err := h.wallet.Credit(r.Context(), target, req.Amount)
	if err != nil {
		log.Printf("[admin] credit error target=%s amount=%d: %v", target, req.Amount, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể nạp xu lúc này")
		return
	}

	note := strings.TrimSpace(req.Note)
	if len(note) > 200 {
		note = note[:200]
	}

	adminUser := auth.UsernameFromContext(r.Context())
	tx, err := h.txs.Record(r.Context(), wallet.Transaction{
		Admin:        adminUser,
		Target:       target,
		Amount:       req.Amount,
		Note:         note,
		BalanceAfter: newBal,
		CreatedAt:    time.Now().UTC(),
	})
	if err != nil {
		log.Printf("[admin] record tx warning target=%s: %v", target, err)
	}

	httpx.JSON(w, http.StatusOK, map[string]any{
		"username":    target,
		"amount":      req.Amount,
		"balance":     newBal,
		"transaction": tx,
	})
}

func (h *Handler) handleTransactions(w http.ResponseWriter, r *http.Request) {
	items, err := h.txs.ListRecent(r.Context(), 50)
	if err != nil {
		log.Printf("[admin] list tx error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải lịch sử nạp xu")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"transactions": items})
}

func (h *Handler) handleListRequests(w http.ResponseWriter, r *http.Request) {
	items, err := h.requests.ListRecent(r.Context(), 50)
	if err != nil {
		log.Printf("[admin] list requests error: %v", err)
		httpx.Error(w, http.StatusInternalServerError, "không thể tải danh sách yêu cầu cấp xu")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"requests": items})
}

func (h *Handler) handleApproveRequest(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, "mã yêu cầu không hợp lệ")
		return
	}

	reqItem, err := h.requests.Approve(r.Context(), id)
	if err != nil {
		if errors.Is(err, wallet.ErrRequestNotFound) || errors.Is(err, wallet.ErrRequestAlreadyDone) {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		log.Printf("[admin] approve request error id=%d: %v", id, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể duyệt yêu cầu lúc này")
		return
	}

	newBal, err := h.wallet.Credit(r.Context(), reqItem.Username, reqItem.Amount)
	if err != nil {
		log.Printf("[admin] credit on approve error id=%d: %v", id, err)
		httpx.Error(w, http.StatusInternalServerError, "không thể cộng xu cho yêu cầu này")
		return
	}

	note := reqItem.Note
	if note == "" {
		note = "Duyệt yêu cầu cấp xu #" + strconv.FormatInt(reqItem.ID, 10)
	}
	adminUser := auth.UsernameFromContext(r.Context())
	tx, _ := h.txs.Record(r.Context(), wallet.Transaction{
		Admin:        adminUser,
		Target:       reqItem.Username,
		Amount:       reqItem.Amount,
		Note:         note,
		BalanceAfter: newBal,
		CreatedAt:    time.Now().UTC(),
	})

	httpx.JSON(w, http.StatusOK, map[string]any{
		"request":     reqItem,
		"balance":     newBal,
		"transaction": tx,
	})
}
