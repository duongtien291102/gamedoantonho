package nim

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
		ID:          "nim",
		Name:        "10. NIM — Gạch Que",
		Description: "4 hàng 1–3–5–7 que: chọn 1 hàng để gạch ít nhất 1 que, ai gạch que cuối thua.",
		Path:        "/games/nim/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
