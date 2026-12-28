package concentration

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
		ID:          "concentration",
		Name:        "06. Concentration — Domino Trí Nhớ",
		Description: "Lật 2 trong 28 quân Domino úp: tổng chấm bằng 12 sẽ thu thập cả đôi.",
		Path:        "/games/concentration/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
