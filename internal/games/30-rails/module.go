package rails30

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
		ID:          "30-rails",
		Name:        "08. 30 Rails — Kiến Trúc Sư Đường Sắt",
		Description: "30 lượt xây mạng đường sắt 6×6: tung 2 xí ngầu chọn hàng/cột & loại đường ray, nối 4 nhà ga, mỏ & ngôi sao thưởng.",
		Path:        "/games/30-rails/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
