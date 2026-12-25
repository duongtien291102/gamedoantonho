package knightchase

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
		ID:          "knight-chase",
		Name:        "08. Knight Chase — Truy Đuổi Quân Mã",
		Description: "Hai quân Mã di chuyển chữ L trên bàn 8×8, để lại dấu X khóa ô.",
		Path:        "/games/knight-chase/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
