package foxintheforest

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
		ID:          "fox-in-the-forest",
		Name:        "09. The Fox in the Forest",
		Description: "Trick-taking 2 người 33 lá: cân bằng số lượt ăn, ăn quá nhiều sẽ bị 0 điểm!",
		Path:        "/games/fox-in-the-forest/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
