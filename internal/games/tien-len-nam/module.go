package tienlennam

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
		ID:          "tien-len-nam",
		Name:        "Tiến Lên Miền Nam",
		Description: "Đánh bài 52 lá 4 người kiểu Miền Nam: Rác, Đôi, Sám, Sảnh, Đôi thông, Tứ quý & Chặt Heo. Hỗ trợ Truyền thống, Nhất ăn tất và Đếm lá.",
		Path:        "/games/tien-len-nam/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
