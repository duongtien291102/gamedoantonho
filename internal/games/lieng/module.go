package lieng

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
		ID:          "lieng",
		Name:        "Liêng — 3 Lá Tố Cược",
		Description: "Đấu bài 3 lá tố cược kịch tính kiểu Việt: Sáp > Liêng > Ảnh (3 Tây) > Điểm, tố thêm, theo hoặc tất tay.",
		Path:        "/games/lieng/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
