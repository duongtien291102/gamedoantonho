package dandelion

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
		ID:          "dandelion",
		Name:        "07. Dandelion — Bồ Công Anh",
		Description: "7 vòng đấu trí bất đối xứng giữa Bồ Công Anh và 8 hướng Gió trên bàn 6×6.",
		Path:        "/games/dandelion/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
