package grapes

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/games"
)

// Module implements games.Module for 09. Bunch of Grapes — Chùm Nho.
type Module struct{}

func NewModule() *Module {
	return &Module{}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "grapes",
		Name:        "09. Bunch of Grapes — Chùm Nho",
		Description: "Di chuyển qua các quả nho tiếp xúc nhau và tô kín quả vừa rời khỏi.",
		Path:        "/games/grapes/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/games/grapes/meta", func(w http.ResponseWriter, _ *http.Request) {
		httpx.JSON(w, http.StatusOK, m.Meta())
	})
}
