package games

import (
	"net/http"

	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
)

// Meta mô tả thông tin hiển thị của mỗi game ở màn hình Lobby.
type Meta struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Path        string `json:"path"`
	Status      string `json:"status"`
}

// Module là interface chung mà mọi game mới cần implement.
type Module interface {
	Meta() Meta
	RegisterRoutes(mux *http.ServeMux)
}

type Registry struct {
	modules []Module
}

func NewRegistry() *Registry {
	return &Registry{}
}

func (r *Registry) Register(m Module) {
	r.modules = append(r.modules, m)
}

func (r *Registry) MountAll(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/games", r.handleList)
	for _, m := range r.modules {
		m.RegisterRoutes(mux)
	}
}

func (r *Registry) handleList(w http.ResponseWriter, _ *http.Request) {
	list := make([]Meta, 0, len(r.modules))
	for _, m := range r.modules {
		list = append(list, m.Meta())
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"games": list,
	})
}
