package ultimatettt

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
		ID:          "ultimate-ttt",
		Name:        "04. Ultimate Tic Tac Toe — Siêu Caro",
		Description: "9 bàn Caro 3×3 lồng nhau — nước đi trước quyết định bàn tiếp theo.",
		Path:        "/games/ultimate-ttt/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
