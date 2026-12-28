package bergen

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
		ID:          "bergen",
		Name:        "04. Bergen — Domino Đầu Đuôi",
		Description: "So khớp hai đầu dãy Domino giống nhau để ghi 2–3 điểm tới mốc 15 điểm.",
		Path:        "/games/bergen/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
