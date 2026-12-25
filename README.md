# Mini Game Hub (`gamedoantonho`)

Nền tảng mini-game 3D theo mô hình **Modular Monolith** bằng **Go + Three.js (Vanilla ES Modules)** nhúng trực tiếp vào 1 binary duy nhất, chạy trên **1 cổng** và lưu dữ liệu trên **MongoDB Atlas**.

## Cấu trúc thư mục

```text
cmd/server/main.go               # Entrypoint, kết nối MongoDB, ghép game modules
internal/
  core/                          # Dùng chung cho tất cả game
    config/                      # Đọc env / .env (PORT, MONGODB_URI, MONGODB_DB...)
    database/                    # Kết nối MongoDB Atlas (pool + timeout)
    httpx/                       # Helper JSON response / request decode
    middleware/                  # Logger, Recover
    wallet/                      # Ví xu dùng chung (MongoStore atomic + MemoryStore fallback)
  games/
    registry.go                  # Interface Module & danh sách game
    doantonho/                   # Module game Đoán To Nhỏ (model, engine, store_mongo, handler, test)
web/
  embed.go                       # //go:embed nhúng toàn bộ FE vào binary Go
  static/
    index.html                   # Sảnh chọn game
    shared/                      # CSS, API/Wallet client, Three.js stage dùng chung
    games/doantonho/             # UI + xúc xắc 3D Three.js riêng của game
.github/workflows/deploy.yml     # CI/CD tự động build & deploy khi merge vào develop
```

## Chạy local

```bash
go run ./cmd/server
```
- Không cấu hình `MONGODB_URI`: tự dùng `MemoryStore` trong RAM để dev nhanh.
- Có `MONGODB_URI` trong `.env`: kết nối trực tiếp MongoDB Atlas.

## Quy trình Git & CI/CD

- Phát triển code trên nhánh `main`.
- Khi sẵn sàng phát hành, merge `main` → `develop`: GitHub Actions tự chạy `go test`, build binary tĩnh `linux/amd64`, upload lên VPS (`/var/www/gamedoantonho/server`) và restart `systemd` trên cổng `2512`.
- Cần khai báo 3 GitHub Repository Secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`.
