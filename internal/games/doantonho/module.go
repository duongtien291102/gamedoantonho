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
	chat := NewChatHub()
	return &Module{
		handler: NewHandler(engine, chat),
		guard:   guard,
	}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "doantonho",
		Name:        "Boardgame Xúc Xắc 3D",
		Description: "Tung 3 xúc xắc 3D: Tài/Xỉu, Chẵn/Lẻ, Bộ đôi, Bão, Tổng điểm và Đơn/Đôi/Ba.",
		Path:        "/games/doantonho/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/games/doantonho/play", m.guard.RequireAuth(m.handler.handlePlay))
	mux.HandleFunc("GET /api/games/doantonho/history", m.guard.RequireAuth(m.handler.handleHistory))
	mux.HandleFunc("GET /api/games/doantonho/stats", m.guard.RequireAuth(m.handler.handleStats))
	mux.HandleFunc("GET /api/games/doantonho/chat", m.guard.RequireAuth(m.handler.handleListChat))
	mux.HandleFunc("POST /api/games/doantonho/chat", m.guard.RequireAuth(m.handler.handlePostChat))
	mux.HandleFunc("DELETE /api/games/doantonho/chat/{id}", m.guard.RequireAdmin(m.handler.handleDeleteChat))
}
