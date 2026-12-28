package haggis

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
		ID:          "haggis",
		Name:        "10. Haggis — Tiến Lên Chiến Thuật",
		Description: "Đánh lẻ, đôi, sảnh hoặc bom J-Q-K để về nhất, có đặt cược đầu ván.",
		Path:        "/games/haggis/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
