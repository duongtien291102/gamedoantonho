package cuttle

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
		ID:          "cuttle",
		Name:        "07. Cuttle — Đấu Bài 21 Điểm",
		Description: "Đấu bài 52 lá kinh điển: ghi 21 điểm, phá bài bằng hiệu ứng hoặc hạ K giảm mốc thắng.",
		Path:        "/games/cuttle/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
