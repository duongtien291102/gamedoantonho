package counterspy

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
		ID:          "counter-spy",
		Name:        "04. Phản Gián / Counter Spy",
		Description: "Suy luận tìm lá bài gián điệp bí mật trong 15 lá bài Tây.",
		Path:        "/games/counter-spy/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
