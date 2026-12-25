package blackhole

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/games"
)

// Module triển khai games.Module cho trò chơi 11. Black Hole — Hố Đen.
type Module struct{}

func NewModule() *Module {
	return &Module{}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "black-hole",
		Name:        "11. Black Hole — Hố Đen",
		Description: "Kim tự tháp 21 ô: điền số 1–10 né Hố Đen cuối cùng có tổng điểm bị hút thấp nhất.",
		Path:        "/games/black-hole/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {
	// Trò chơi chạy hoàn toàn trên client từ static assets /games/black-hole/.
}
