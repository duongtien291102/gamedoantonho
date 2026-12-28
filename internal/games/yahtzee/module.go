package yahtzee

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
		ID:          "yahtzee",
		Name:        "02. Yahtzee — Poker Xí Ngầu",
		Description: "5 xí ngầu, tối đa 3 lần đổ mỗi lượt: giữ mặt đẹp và ghi điểm vào 13 hạng mục để đạt tổng điểm cao nhất.",
		Path:        "/games/yahtzee/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
