package solitairedice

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
		ID:          "solitaire-dice",
		Name:        "04. Solitaire Dice — Nghệ Thuật Ghép Cặp",
		Description: "Câu đố xí ngầu kinh điển của Sid Sackson (1969): ghép 5 viên thành 2 cặp tổng và 1 viên bỏ đi để tối ưu 11 hàng điểm.",
		Path:        "/games/solitaire-dice/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
