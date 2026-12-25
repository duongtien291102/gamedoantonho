package doantonho

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"github.com/duongtien291102/gamedoantonho/internal/games"
)

type Module struct {
	handler *Handler
	guard   *auth.Guard
}

func NewModule(w wallet.Store, rounds RoundStore, guard *auth.Guard) *Module {
	engine := NewEngine(w, rounds)
	return &Module{
		handler: NewHandler(engine),
		guard:   guard,
	}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "doantonho",
		Name:        "Đoán To Nhỏ 3D",
		Description: "Tung 3 xúc xắc 3D: Nhỏ (3–10) hoặc To (11–18), thắng nhận x2 xu.",
		Path:        "/games/doantonho/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/games/doantonho/play", m.guard.RequireAuth(m.handler.handlePlay))
	mux.HandleFunc("GET /api/games/doantonho/history", m.guard.RequireAuth(m.handler.handleHistory))
}
