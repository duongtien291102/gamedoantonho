package orderchaos

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/games"
)

// Module implements games.Module for 05. Order and Chaos.
type Module struct{}

func NewModule() *Module {
	return &Module{}
}

func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "order-chaos",
		Name:        "05. Order and Chaos — Trật Tự & Hỗn Loạn",
		Description: "Bàn 6×6: cả hai tự do chọn X hoặc O mỗi lượt để tạo hoặc phá chuỗi 5.",
		Path:        "/games/order-chaos/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {
	// Game chạy hoàn toàn phía client; giữ method để thỏa interface games.Module.
}
