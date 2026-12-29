package tan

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
		ID:          "tan",
		Name:        "Tấn (Durak — Bài Nga)",
		Description: "Bài Nga kinh điển: 36 hoặc 52 lá, 8 lá/người, tấn – đỡ – nhồi theo chất chủ để thoát bài sớm nhất.",
		Path:        "/games/tan/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
