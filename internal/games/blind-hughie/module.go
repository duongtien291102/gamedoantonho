package blindhughie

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
		ID:          "blind-hughie",
		Name:        "05. Blind Hughie — Domino Bịt Mắt",
		Description: "Xếp hàng quân úp, lật từng quân bên phải để nối hoặc đẩy về cuối hàng.",
		Path:        "/games/blind-hughie/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
