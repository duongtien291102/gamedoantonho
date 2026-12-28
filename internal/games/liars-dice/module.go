package liarsdice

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
		ID:          "liars-dice",
		Name:        "10. Liar's Dice — Xí Ngầu Nói Dối",
		Description: "Đấu 4 người (bạn và 3 Bot, mỗi người 5 xí ngầu): nâng giá đặt cược mặt xí ngầu hoặc tố nói dối để mở chén.",
		Path:        "/games/liars-dice/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
