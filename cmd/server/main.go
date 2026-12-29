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
	"github.com/duongtien291102/gamedoantonho/internal/core/stats"
	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"github.com/duongtien291102/gamedoantonho/internal/games"
	rails30 "github.com/duongtien291102/gamedoantonho/internal/games/30-rails"
	batay "github.com/duongtien291102/gamedoantonho/internal/games/ba-tay"
	"github.com/duongtien291102/gamedoantonho/internal/games/bergen"
	blackhole "github.com/duongtien291102/gamedoantonho/internal/games/black-hole"
	blindhughie "github.com/duongtien291102/gamedoantonho/internal/games/blind-hughie"
	"github.com/duongtien291102/gamedoantonho/internal/games/braverats"
	"github.com/duongtien291102/gamedoantonho/internal/games/bridges"
	"github.com/duongtien291102/gamedoantonho/internal/games/concentration"
	counterspy "github.com/duongtien291102/gamedoantonho/internal/games/counter-spy"
	"github.com/duongtien291102/gamedoantonho/internal/games/coup"
	"github.com/duongtien291102/gamedoantonho/internal/games/cuttle"
	"github.com/duongtien291102/gamedoantonho/internal/games/dandelion"
	"github.com/duongtien291102/gamedoantonho/internal/games/decathlon"
	"github.com/duongtien291102/gamedoantonho/internal/games/doantonho"
	dominofreecell "github.com/duongtien291102/gamedoantonho/internal/games/domino-freecell"
	"github.com/duongtien291102/gamedoantonho/internal/games/farkle"
	foxintheforest "github.com/duongtien291102/gamedoantonho/internal/games/fox-in-the-forest"
	"github.com/duongtien291102/gamedoantonho/internal/games/grapes"
	"github.com/duongtien291102/gamedoantonho/internal/games/haggis"
	invinomorte "github.com/duongtien291102/gamedoantonho/internal/games/in-vino-morte"
	knightchase "github.com/duongtien291102/gamedoantonho/internal/games/knight-chase"
	"github.com/duongtien291102/gamedoantonho/internal/games/knucklebones"
	"github.com/duongtien291102/gamedoantonho/internal/games/lasso"
	liarsdice "github.com/duongtien291102/gamedoantonho/internal/games/liars-dice"
	"github.com/duongtien291102/gamedoantonho/internal/games/lieng"
	"github.com/duongtien291102/gamedoantonho/internal/games/matador"
	maubinh "github.com/duongtien291102/gamedoantonho/internal/games/mau-binh"
	mexicantrain "github.com/duongtien291102/gamedoantonho/internal/games/mexican-train"
	"github.com/duongtien291102/gamedoantonho/internal/games/muggins"
	"github.com/duongtien291102/gamedoantonho/internal/games/nim"
	ninetynine "github.com/duongtien291102/gamedoantonho/internal/games/ninety-nine"
	numberchain "github.com/duongtien291102/gamedoantonho/internal/games/number-chain"
	orderchaos "github.com/duongtien291102/gamedoantonho/internal/games/order-chaos"
	"github.com/duongtien291102/gamedoantonho/internal/games/phom"
	"github.com/duongtien291102/gamedoantonho/internal/games/poker"
	"github.com/duongtien291102/gamedoantonho/internal/games/qwinto"
	"github.com/duongtien291102/gamedoantonho/internal/games/qwixx"
	"github.com/duongtien291102/gamedoantonho/internal/games/regicide"
	rowcall "github.com/duongtien291102/gamedoantonho/internal/games/row-call"
	samloc "github.com/duongtien291102/gamedoantonho/internal/games/sam-loc"
	"github.com/duongtien291102/gamedoantonho/internal/games/scoundrel"
	"github.com/duongtien291102/gamedoantonho/internal/games/sim"
	"github.com/duongtien291102/gamedoantonho/internal/games/skull"
	solitairedice "github.com/duongtien291102/gamedoantonho/internal/games/solitaire-dice"
	"github.com/duongtien291102/gamedoantonho/internal/games/tan"
	"github.com/duongtien291102/gamedoantonho/internal/games/tenzi"
	texas42 "github.com/duongtien291102/gamedoantonho/internal/games/texas-42"
	tienlenbac "github.com/duongtien291102/gamedoantonho/internal/games/tien-len-bac"
	tienlennam "github.com/duongtien291102/gamedoantonho/internal/games/tien-len-nam"
	"github.com/duongtien291102/gamedoantonho/internal/games/trio"
	ultimatettt "github.com/duongtien291102/gamedoantonho/internal/games/ultimate-ttt"
	"github.com/duongtien291102/gamedoantonho/internal/games/wheel"
	xidach "github.com/duongtien291102/gamedoantonho/internal/games/xi-dach"
	xito "github.com/duongtien291102/gamedoantonho/internal/games/xi-to"
	"github.com/duongtien291102/gamedoantonho/internal/games/yahtzee"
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
		wheelStore   wheel.Store
		statsStore   stats.Store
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
		ws, err := wheel.NewMongoStore(ctx, conn.DB)
		if err != nil {
			log.Fatalf("không thể khởi tạo index wheel MongoDB: %v", err)
		}
		ss, err := stats.NewMongoStore(ctx, conn.DB)
		if err != nil {
			log.Fatalf("không thể khởi tạo index game_stats MongoDB: %v", err)
		}
		authStore = auth.NewMongoStore(conn.DB)
		walletStore = wallet.NewMongoStore(conn.DB, cfg.InitialBalance)
		txStore = ts
		requestStore = rq
		roundStore = rs
		wheelStore = ws
		statsStore = ss
		storageMode = "mongodb:" + cfg.MongoDB
	} else {
		authStore = auth.NewMemoryStore()
		walletStore = wallet.NewMemoryStore(cfg.InitialBalance)
		txStore = wallet.NewMemoryTxStore()
		requestStore = wallet.NewMemoryRequestStore()
		roundStore = doantonho.NewMemoryRoundStore()
		wheelStore = wheel.NewMemoryStore()
		statsStore = stats.NewMemoryStore()
	}

	if err := authStore.EnsureAdmin(ctx, cfg.AdminUsername, cfg.AdminPassword); err != nil {
		log.Fatalf("không thể khởi tạo tài khoản admin: %v", err)
	}

	tokens := auth.NewTokenManager(cfg.JWTSecret)
	guard := auth.NewGuard(tokens)

	authHandler := auth.NewHandler(authStore, walletStore, tokens, guard)
	authHandler.SetInviteCode(cfg.InviteCode)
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
	roomsHandler := rooms.NewHandler(rooms.NewStoreWithWallet(walletStore, txStore), guard)
	statsHandler := stats.NewHandler(statsStore, guard)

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
	// 8 Board Game Domino
	registry.Register(mexicantrain.NewModule())
	registry.Register(matador.NewModule())
	registry.Register(muggins.NewModule())
	registry.Register(bergen.NewModule())
	registry.Register(blindhughie.NewModule())
	registry.Register(concentration.NewModule())
	registry.Register(texas42.NewModule())
	registry.Register(dominofreecell.NewModule())
	// 12 Board Game Bài Tây
	registry.Register(trio.NewModule())
	registry.Register(skull.NewModule())
	registry.Register(invinomorte.NewModule())
	registry.Register(counterspy.NewModule())
	registry.Register(regicide.NewModule())
	registry.Register(scoundrel.NewModule())
	registry.Register(cuttle.NewModule())
	registry.Register(braverats.NewModule())
	registry.Register(foxintheforest.NewModule())
	registry.Register(haggis.NewModule())
	registry.Register(coup.NewModule())
	registry.Register(ninetynine.NewModule())
	// 10 Board Game Xí Ngầu, Giấy & Bút
	registry.Register(knucklebones.NewModule())
	registry.Register(yahtzee.NewModule())
	registry.Register(farkle.NewModule())
	registry.Register(solitairedice.NewModule())
	registry.Register(decathlon.NewModule())
	registry.Register(qwixx.NewModule())
	registry.Register(qwinto.NewModule())
	registry.Register(rails30.NewModule())
	registry.Register(tenzi.NewModule())
	registry.Register(liarsdice.NewModule())
	// Bài Dân Gian Việt Nam (Đợt 1)
	registry.Register(batay.NewModule())
	registry.Register(lieng.NewModule())
	registry.Register(xidach.NewModule())
	// Bài Dân Gian Việt Nam (Đợt 2)
	registry.Register(tienlennam.NewModule())
	registry.Register(tienlenbac.NewModule())
	registry.Register(samloc.NewModule())
	registry.Register(tan.NewModule())
	// Bài Dân Gian Việt Nam & Poker (Đợt 3 & 4)
	registry.Register(phom.NewModule())
	registry.Register(maubinh.NewModule())
	registry.Register(xito.NewModule())
	registry.Register(poker.NewModule())
	wheelMod := wheel.NewModule(walletStore, txStore, wheelStore, guard)
	if cfg.TuviAPIURL != "" && cfg.TuviWheelSecret != "" {
		wheelMod.SetTuviIssuer(wheel.NewTuviHTTPClient(cfg.TuviAPIURL, cfg.TuviWheelSecret))
	}
	registry.Register(wheelMod)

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
	statsHandler.RegisterRoutes(mux)
	registry.MountAll(mux)
	mux.Handle("/", http.FileServer(http.FS(web.StaticFS())))

	authLimiter := middleware.RateLimitPaths(
		[]string{"/api/auth/login", "/api/auth/register", "/api/auth/change-password", "/api/games/doantonho/chat", "/api/games/wheel/spin"},
		20,
		time.Minute,
	)
	handler := middleware.Recover(middleware.Logger(authLimiter(mux)))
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
