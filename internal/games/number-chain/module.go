package numberchain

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
		ID:          "number-chain",
		Name:        "12. Number Chain — Chuỗi Số",
		Description: "Mở rộng hoặc rẽ nhánh chuỗi số trên bàn 6×6 để đạt số đơn lẻ lớn nhất.",
		Path:        "/games/number-chain/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {
	// Trò chơi chạy hoàn toàn phía client (2 người cùng máy / đấu với Bot).
}
