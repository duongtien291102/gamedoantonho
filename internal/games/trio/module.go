package trio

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
		ID:          "trio",
		Name:        "01. nana / Trio",
		Description: "Ghi nhớ, thu thập bộ ba bằng cách lật bài giữa bàn hoặc soi bài lớn/nhỏ nhất.",
		Path:        "/games/trio/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
