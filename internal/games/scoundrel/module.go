package scoundrel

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
		ID:          "scoundrel",
		Name:        "06. Scoundrel — Hầm Ngục",
		Description: "Sinh tồn 44 lá hầm ngục với 20 máu: Quái vật, Vũ khí và Bình hồi máu.",
		Path:        "/games/scoundrel/",
		Status:      "ready",
	}
}

func (m *Module) RegisterRoutes(_ *http.ServeMux) {}
