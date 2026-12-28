package qwinto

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
		ID:          "qwinto",
		Name:        "07. Qwinto — Điền Số Đau Đầu",
		Description: "3 xí ngầu đỏ–vàng–tím, điền tổng vào 3 hàng lệch nhau tăng dần, không trùng cột, săn ngũ giác thưởng.",
		Path:        "/games/qwinto/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
