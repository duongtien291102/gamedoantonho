package ninetynine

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
		ID:          "ninety-nine",
		Name:        "12. Ninety-Nine (99) — Dự Đoán Lượt",
		Description: "Dùng 3 lá bài đặt cược số lượt ăn (♦=0, ♠=1, ♥=2, ♣=3) rồi đấu 9 lượt.",
		Path:        "/games/ninety-nine/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
