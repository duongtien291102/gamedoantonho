package sim

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/games"
)

// Module implements games.Module for 02. SIM — Né Tam Giác.
type Module struct{}

// NewModule creates a new SIM game module.
func NewModule() *Module {
	return &Module{}
}

// Meta returns the lobby metadata for the SIM game.
func (m *Module) Meta() games.Meta {
	return games.Meta{
		ID:          "sim",
		Name:        "02. SIM — Né Tam Giác",
		Description: "Nối 2 chấm trên lục giác và né tạo thành tam giác cùng màu.",
		Path:        "/games/sim/",
		Status:      "ready",
	}
}

// RegisterRoutes registers HTTP routes for the SIM game (static-only game).
func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
