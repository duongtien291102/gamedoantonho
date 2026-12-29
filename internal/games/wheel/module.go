package wheel

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"github.com/duongtien291102/gamedoantonho/internal/games"
)

type Module struct {
	engine *Engine
	guard  *auth.Guard
}

func NewModule(w wallet.Store, txs wallet.TxStore, s Store, guard *auth.Guard) *Module {
	return &Module{
		engine: NewEngine(w, txs, s),
		guard:  guard,
	}
}

func (m *Module) SetTuviIssuer(issuer TuviIssuer) {
	m.engine.SetTuviIssuer(issuer)
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "wheel",
		Name:        "Vòng Quay May Mắn",
		Description: "1 lượt miễn phí mỗi ngày: trúng 10K, xem 1 lá tử vi Free, hoặc +1K/5K/10K xu!",
		Path:        "/games/wheel/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/games/wheel/status", m.guard.RequireAuth(m.handleStatus))
	mux.HandleFunc("POST /api/games/wheel/spin", m.guard.RequireAuth(m.handleSpin))
	mux.HandleFunc("GET /api/admin/wheel/claims", m.guard.RequireAdmin(m.handleAdminClaims))
	mux.HandleFunc("POST /api/admin/wheel/claims/{id}/deliver", m.guard.RequireAdmin(m.handleAdminDeliver))
}

func (m *Module) handleStatus(w http.ResponseWriter, r *http.Request) {
	username := auth.UsernameFromContext(r.Context())
	freeAvail, bal, spins, claims, err := m.engine.Status(r.Context(), username)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể tải thông tin vòng quay")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"prizes":        Prizes,
		"spinCost":      SpinCost,
		"freeAvailable": freeAvail,
		"balance":       bal,
		"recentSpins":   spins,
		"myClaims":      claims,
	})
}

func (m *Module) handleSpin(w http.ResponseWriter, r *http.Request) {
	username := auth.UsernameFromContext(r.Context())
	res, err := m.engine.Spin(r.Context(), username)
	if err != nil {
		if errors.Is(err, wallet.ErrInsufficientBalance) {
			httpx.Error(w, http.StatusBadRequest, "Số dư không đủ 2.000 xu để quay thêm (bạn vẫn có 1 lượt miễn phí mỗi ngày)")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "không thể thực hiện quay lúc này")
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (m *Module) handleAdminClaims(w http.ResponseWriter, r *http.Request) {
	claims, err := m.engine.store.ListSpecialClaims(r.Context(), 50)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "không thể tải danh sách giải thưởng vòng quay")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"claims": claims})
}

func (m *Module) handleAdminDeliver(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, "ID giải thưởng không hợp lệ")
		return
	}
	updated, err := m.engine.store.MarkDelivered(r.Context(), id)
	if err != nil {
		httpx.Error(w, http.StatusNotFound, err.Error())
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"claim": updated})
}
