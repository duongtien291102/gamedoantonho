package mexicantrain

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
		ID:          "mexican-train",
		Name:        "01. Mexican Train — Chuyến Tàu Mexico",
		Description: "Xây đoàn tàu Domino từ ga [6|6], nối tàu chung hoặc tàu đối thủ đang mở.",
		Path:        "/games/mexican-train/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
