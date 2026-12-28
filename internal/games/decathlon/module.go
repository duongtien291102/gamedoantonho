package decathlon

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
		ID:          "decathlon",
		Name:        "05. Decathlon — Olympic Trên Bàn",
		Description: "Thập môn phối hợp 8 xí ngầu của Reiner Knizia: qua 10 môn điền kinh, chốt điểm & cân nhắc rủi ro.",
		Path:        "/games/decathlon/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
