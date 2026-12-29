package batay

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
		ID:          "ba-tay",
		Name:        "Ba Tây (Ba Cây)",
		Description: "Đấu 3 lá kinh điển với 3 Bot VIP: nặn bài từng lá, săn Ba Tây và so chất ♥ > ♦ > ♣ > ♠.",
		Path:        "/games/ba-tay/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
