package knucklebones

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
		ID:          "knucklebones",
		Name:        "01. Knucklebones — Đấu Trường Xí Ngầu",
		Description: "Hai bàn 3×3: đặt xí ngầu vào cột để nhân điểm cùng mặt và xóa sạch xí ngầu trùng giá trị ở cột đối diện của đối thủ.",
		Path:        "/games/knucklebones/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
