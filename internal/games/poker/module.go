package poker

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
		ID:          "poker",
		Name:        "Poker (Texas Hold'em)",
		Description: "Xì tố Texas Hold'em chuẩn quốc tế 4 người: Pre-flop, Flop, Turn, River, chia nồi phụ tất tay và so 5 lá mạnh nhất từ 7 lá.",
		Path:        "/games/poker/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
