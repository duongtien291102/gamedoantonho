package bridges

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
		ID:          "bridges",
		Name:        "03. Bridges — Bắc Cầu",
		Description: "Bắc cầu qua đúng 3 vùng liền kề trên bản đồ 40–48 vùng.",
		Path:        "/games/bridges/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {
	// Bridges runs client-side (2P local & vs Bot); static assets are served under /games/bridges/.
}
