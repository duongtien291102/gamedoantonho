package config

import (
	"bufio"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port           string
	AppEnv         string
	InitialBalance int64
	MongoURI       string
	MongoDB        string
	JWTSecret      string
	AdminUsername  string
	AdminPassword   string
	InviteCode      string
	TuviAPIURL      string
	TuviWheelSecret string
}

func Load() Config {
	loadDotEnv(".env")

	return Config{
		Port:           getEnv("PORT", "8080"),
		AppEnv:         getEnv("APP_ENV", "development"),
		InitialBalance: getEnvInt64("INITIAL_BALANCE", 5000),
		MongoURI:       os.Getenv("MONGODB_URI"),
		MongoDB:        getEnv("MONGODB_DB", "gamedoantonho"),
		JWTSecret:      getEnv("JWT_SECRET", "dev-only-secret-change-in-prod"),
		AdminUsername:  getEnv("ADMIN_USERNAME", "admin"),
		AdminPassword:   getEnv("ADMIN_PASSWORD", "123456"),
		InviteCode:      strings.TrimSpace(os.Getenv("INVITE_CODE")),
		TuviAPIURL:      strings.TrimRight(strings.TrimSpace(os.Getenv("TUVI_API_URL")), "/"),
		TuviWheelSecret: strings.TrimSpace(os.Getenv("TUVI_WHEEL_SECRET")),
	}
}

func (c Config) Addr() string {
	return ":" + c.Port
}

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if k != "" && os.Getenv(k) == "" {
			_ = os.Setenv(k, v)
		}
	}
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

func getEnvInt64(key string, fallback int64) int64 {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return fallback
	}
	return v
}
