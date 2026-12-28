package dominofreecell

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
		ID:          "domino-freecell",
		Name:        "08. Domino FreeCell — Xếp Cờ Một Người",
		Description: "Xếp 21 quân Domino về 7 cột nền [0|0]–[6|0] theo luật FreeCell một người chơi.",
		Path:        "/games/domino-freecell/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
