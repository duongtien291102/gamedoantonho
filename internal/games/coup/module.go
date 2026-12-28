package coup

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
		ID:          "coup",
		Name:        "11. Coup — Ẩn Vai & Nói Dối",
		Description: "Sở hữu 2 nhân vật bí mật: Duke, Assassin, Captain, Ambassador, Contessa — lật tẩy hoặc Coup!",
		Path:        "/games/coup/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
