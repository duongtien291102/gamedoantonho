package matador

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
		ID:          "matador",
		Name:        "02. Matador — Domino Tổng 7",
		Description: "Nối hai mặt Domino có tổng bằng 7, dùng 4 quân Matador phá thế.",
		Path:        "/games/matador/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
