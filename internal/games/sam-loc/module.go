package samloc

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
		ID:          "sam-loc",
		Name:        "Sâm Lốc",
		Description: "Đấu bài Sâm Lốc 10 lá kiểu Việt: không xét chất, sảnh nối vòng A-2-3, Tứ quý chặt 2, Báo Sâm/Xin làng, Báo 1 lá.",
		Path:        "/games/sam-loc/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
