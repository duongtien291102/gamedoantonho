package rowcall

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/games"
)

// Module implements games.Module for Row Call (06. Row Call).
type Module struct{}

// NewModule creates a new Row Call game module.
func NewModule() *Module {
	return &Module{}
}

// Meta returns the lobby metadata for Row Call.
func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "row-call",
		Name:        "06. Row Call — Bạn Chọn Hàng, Tôi Chọn Ô",
		Description: "Bàn 4×4: bạn chọn hàng/cột, đối thủ chỉ định ô đặt quân của bạn.",
		Path:        "/games/row-call/",
		Status:      "ready",
	}
}

// RegisterRoutes registers HTTP routes for Row Call.
// Row Call runs client-side (2P local & vs Bot), so no extra API routes are needed.
func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
