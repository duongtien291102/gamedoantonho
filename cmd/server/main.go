package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/admin"
	"github.com/duongtien291102/gamedoantonho/internal/core/auth"
	"github.com/duongtien291102/gamedoantonho/internal/core/config"
	"github.com/duongtien291102/gamedoantonho/internal/core/database"
	"github.com/duongtien291102/gamedoantonho/internal/core/httpx"
	"github.com/duongtien291102/gamedoantonho/internal/core/middleware"
	"github.com/duongtien291102/gamedoantonho/internal/core/rooms"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"github.com/duongtien291102/gamedoantonho/internal/games"
	blackhole "github.com/duongtien291102/gamedoantonho/internal/games/black-hole"
	"github.com/duongtien291102/gamedoantonho/internal/games/bridges"
	"github.com/duongtien291102/gamedoantonho/internal/games/dandelion"
	"github.com/duongtien291102/gamedoantonho/internal/games/doantonho"
	"github.com/duongtien291102/gamedoantonho/internal/games/grapes"
	knightchase "github.com/duongtien291102/gamedoantonho/internal/games/knight-chase"
	"github.com/duongtien291102/gamedoantonho/internal/games/lasso"
	"github.com/duongtien291102/gamedoantonho/internal/games/nim"
	numberchain "github.com/duongtien291102/gamedoantonho/internal/games/number-chain"
	orderchaos "github.com/duongtien291102/gamedoantonho/internal/games/order-chaos"
	rowcall "github.com/duongtien291102/gamedoantonho/internal/games/row-call"
	"github.com/duongtien291102/gamedoantonho/internal/games/sim"
	ultimatettt "github.com/duongtien291102/gamedoantonho/internal/games/ultimate-ttt"
	"github.com/duongtien291102/gamedoantonho/web"
)

func main() {
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	var (
		mongoConn    *database.Mongo
		authStore    auth.Store
		walletStore  wallet.Store
		txStore      wallet.TxStore
		requestStore wallet.RequestStore
		roundStore   doantonho.RoundStore
		storageMode  = "memory"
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
			log.Fatalf("không thể khởi tạo index rounds MongoDB: %v", err)
		}
		ts, err := wallet.NewMongoTxStore(ctx, conn.DB)
		if err != nil {
			log.Fatalf("không thể khởi tạo index transactions MongoDB: %v", err)
		}
		rq, err := wallet.NewMongoRequestStore(ctx, conn.DB)
		if err != nil {
			log.Fatalf("không thể khởi tạo index requests MongoDB: %v", err)
		}
		authStore = auth.NewMongoStore(conn.DB)
		walletStore = wallet.NewMongoStore(conn.DB, cfg.InitialBalance)
		txStore = ts
		requestStore = rq
		roundStore = rs
		storageMode = "mongodb:" + cfg.MongoDB
	} else {
		authStore = auth.NewMemoryStore()
		walletStore = wallet.NewMemoryStore(cfg.InitialBalance)
		txStore = wallet.NewMemoryTxStore()
		requestStore = wallet.NewMemoryRequestStore()
		roundStore = doantonho.NewMemoryRoundStore()
	}

	if err := authStore.EnsureAdmin(ctx, cfg.AdminUsername, cfg.AdminPassword); err != nil {
		log.Fatalf("không thể khởi tạo tài khoản admin: %v", err)
	}

	tokens := auth.NewTokenManager(cfg.JWTSecret)
	guard := auth.NewGuard(tokens)

	authHandler := auth.NewHandler(authStore, walletStore, tokens, guard)
	walletHandler := wallet.NewHandler(
		walletStore,
		txStore,
		requestStore,
		guard.RequireAuth,
		func(r *http.Request) string { return auth.UsernameFromContext(r.Context()) },
		func(r *http.Request) string {
			if c, ok := auth.ClaimsFromContext(r.Context()); ok {
				return string(c.Role)
			}
			return "player"
		},
	)
	adminHandler := admin.NewHandler(authStore, walletStore, txStore, requestStore, guard)
	roomsHandler := rooms.NewHandler(rooms.NewStore(), guard)

	registry := games.NewRegistry()
	// Thêm game mới sau này chỉ cần đăng ký 1 dòng tại đây:
	registry.Register(doantonho.NewModule(walletStore, roundStore, guard))
	registry.Register(lasso.NewModule())
	registry.Register(sim.NewModule())
	registry.Register(bridges.NewModule())
	registry.Register(ultimatettt.NewModule())
	registry.Register(orderchaos.NewModule())
	registry.Register(rowcall.NewModule())
	registry.Register(dandelion.NewModule())
	registry.Register(knightchase.NewModule())
	registry.Register(grapes.NewModule())
	registry.Register(nim.NewModule())
	registry.Register(blackhole.NewModule())
	registry.Register(numberchain.NewModule())

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]string{
			"status":  "ok",
			"storage": storageMode,
		})
	})
	authHandler.RegisterRoutes(mux)
	walletHandler.RegisterRoutes(mux)
	adminHandler.RegisterRoutes(mux)
	roomsHandler.RegisterRoutes(mux)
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
