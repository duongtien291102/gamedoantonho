package braverats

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
		ID:          "braverats",
		Name:        "08. BraveRats — Gia Tộc Chuột",
		Description: "Đọc vị đối thủ: chọn đồng thời 1 trong 8 chiến binh (0–7) với năng lực đảo ngược.",
		Path:        "/games/braverats/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
