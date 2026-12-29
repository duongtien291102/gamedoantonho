package tienlenbac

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
		ID:          "tien-len-bac",
		Name:        "Tiến Lên Miền Bắc",
		Description: "Đấu bài Tiến Lên Miền Bắc chuẩn luật chặt: đồng chất, đồng màu, sảnh cùng chất, tứ quý chặt 2, cấm về 2 cuối.",
		Path:        "/games/tien-len-bac/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
