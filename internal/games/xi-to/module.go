package xito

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
		ID:          "xi-to",
		Name:        "Xì Tố (5-Card Stud VN)",
		Description: "Đấu bài Xì Tố 32 lá (7→A) kiểu Việt: 1 lá tẩy úp, 4 lá ngửa qua 4 vòng tố cược, so bài từ Thùng phá sảnh đến Mậu thầu.",
		Path:        "/games/xi-to/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
