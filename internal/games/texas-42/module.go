package texas42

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
		ID:          "texas-42",
		Name:        "07. Texas 42 — Trick-Taking Domino",
		Description: "Đấu giá 30–42 điểm, chọn chất chủ và ăn lượt theo đội 2v2 với 28 quân Domino.",
		Path:        "/games/texas-42/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
