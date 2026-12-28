package invinomorte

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
		ID:          "in-vino-morte",
		Name:        "03. In Vino Morte — Rượu & Thuốc Độc",
		Description: "Chủ tiệc chia bí mật Rượu hoặc Thuốc Độc — uống ly mình hay đổi ly?",
		Path:        "/games/in-vino-morte/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
