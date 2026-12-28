package skull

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
		ID:          "skull",
		Name:        "02. Skull — Hoa & Đầu Lâu",
		Description: "Bluffing & push-your-luck: đặt bài úp, đấu giá lật bài né Đầu Lâu.",
		Path:        "/games/skull/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
