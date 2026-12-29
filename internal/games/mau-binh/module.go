package maubinh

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
		ID:          "mau-binh",
		Name:        "Mậu Binh (Binh Xập Xám)",
		Description: "Xếp 13 lá thành 3 chi (Đầu 3 • Giữa 5 • Cuối 5), tránh Binh Lủng, so chi từng bước với 3 Bot, hỗ trợ Tới trắng & Sập hầm.",
		Path:        "/games/mau-binh/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
