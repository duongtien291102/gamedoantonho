package xidach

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
		ID:          "xi-dach",
		Name:        "Xì Dách (Blackjack VN)",
		Description: "Đấu 21 điểm kiểu Việt Nam với Nhà Cái & 2 Bot tụ con: Xì Bàn > Xì Dách > Ngũ Linh > 16–21 điểm > Non > Quắc.",
		Path:        "/games/xi-dach/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
