package qwixx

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
		ID:          "qwixx",
		Name:        "06. Qwixx — Một Đi Không Trở Lại",
		Description: "6 xí ngầu màu, gạch số từ trái sang phải không quay đầu, khóa hàng lấy điểm tam giác!",
		Path:        "/games/qwixx/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
