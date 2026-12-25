package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/config"
	"github.com/duongtien291102/gamedoantonho/internal/core/database"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/middleware"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"github.com/duongtien291102/gamedoantonho/internal/games"
	"github.com/duongtien291102/gamedoantonho/internal/games/doantonho"
	"github.com/duongtien291102/gamedoantonho/web"
)

func main() {
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	var (
		mongoConn   *database.Mongo
		walletStore wallet.Store
		roundStore  doantonho.RoundStore
		storageMode = "memory"
	)

	if cfg.MongoURI != "" {
		conn, err := database.ConnectMongo(ctx, cfg.MongoURI, cfg.MongoDB)
		if err != nil {
			log.Fatalf("không thể kết nối MongoDB: %v", err)
		}
		mongoConn = conn
		defer func() {
			closeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = mongoConn.Close(closeCtx)
		}()

		rs, err := doantonho.NewMongoRoundStore(ctx, conn.DB)
		if err != nil {
			log.Fatalf("không thể khởi tạo index MongoDB: %v", err)
		}
		walletStore = wallet.NewMongoStore(conn.DB, cfg.InitialBalance)
		roundStore = rs
		storageMode = "mongodb:" + cfg.MongoDB
	} else {
		walletStore = wallet.NewMemoryStore(cfg.InitialBalance)
		roundStore = doantonho.NewMemoryRoundStore()
	}

	walletHandler := wallet.NewHandler(walletStore)

	registry := games.NewRegistry()
	// Thêm game mới sau này chỉ cần đăng ký 1 dòng tại đây:
	registry.Register(doantonho.NewModule(walletStore, roundStore))

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]string{
			"status":  "ok",
			"storage": storageMode,
		})
	})
	walletHandler.RegisterRoutes(mux)
	registry.MountAll(mux)
	mux.Handle("/", http.FileServer(http.FS(web.StaticFS())))

	handler := middleware.Recover(middleware.Logger(mux))
	srv := &http.Server{
		Addr:              cfg.Addr(),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("Server chạy tại http://localhost%s (env=%s, storage=%s)", cfg.Addr(), cfg.AppEnv, storageMode)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("Đang tắt server...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
