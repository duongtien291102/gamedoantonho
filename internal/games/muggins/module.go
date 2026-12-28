package muggins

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
		ID:          "muggins",
		Name:        "03. Muggins — Domino Bội Số Của 5",
		Description: "Nối cùng số chấm và tính tổng hai đầu chia hết cho 5 để đạt 100 điểm.",
		Path:        "/games/muggins/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
