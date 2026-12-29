package phom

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
		ID:          "phom",
		Name:        "Phỏm (Tá Lả)",
		Description: "Đấu bài Phỏm (Tá Lả) 4 người chuẩn vị Việt: ăn bài, rút nọc, tạo Phỏm ngang/dọc, hạ Phỏm, gửi bài, săn Ù & né Cháy (Móm).",
		Path:        "/games/phom/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
