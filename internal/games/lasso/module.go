package lasso

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/games"
)

type Module struct{}

func NewModule() *Module {
	return &Module{}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "lasso",
		Name:        "01. Lasso — Thòng Lọng",
		Description: "Kéo đường nối không cắt nhau giữa 25 chấm và khoanh thòng lọng.",
		Path:        "/games/lasso/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {
	// Client-side game; no backend API routes required.
}
