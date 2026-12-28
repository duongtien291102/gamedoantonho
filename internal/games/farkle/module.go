package farkle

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
		ID:          "farkle",
		Name:        "03. Farkle — Tham Thì Thâm",
		Description: "Đổ 6 xí ngầu tích điểm lên 10.000: chọn giữ tổ hợp ăn điểm, liều đổ tiếp hay chốt điểm an toàn trước khi dính Farkle!",
		Path:        "/games/farkle/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
