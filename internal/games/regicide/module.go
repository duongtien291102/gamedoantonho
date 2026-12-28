package regicide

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
		ID:          "regicide",
		Name:        "05. Regicide — Diệt Vương",
		Description: "Co-op đánh bại 12 quân Hoàng gia J, Q, K bằng năng lực 4 chất bài.",
		Path:        "/games/regicide/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
