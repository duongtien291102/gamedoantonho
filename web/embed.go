package web

import (
	"embed"
	"io/fs"
)

//go:embed all:static
var rawFS embed.FS

// StaticFS trả về filesystem gốc tại thư mục static/ để mount vào HTTP server.
func StaticFS() fs.FS {
	sub, err := fs.Sub(rawFS, "static")
	if err != nil {
		panic(err)
	}
	return sub
}
