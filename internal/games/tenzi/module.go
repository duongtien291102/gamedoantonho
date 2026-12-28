package tenzi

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
		ID:          "tenzi",
		Name:        "09. Tenzi — Nhanh Tay Nhanh Mắt",
		Description: "Tung 10 xí ngầu cùng lúc và đua tốc độ với 3 Bot: Classic (10 mặt giống nhau) hoặc Splitzi (5+5).",
		Path:        "/games/tenzi/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
