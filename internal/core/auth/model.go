package auth

import (
	"errors"
	"regexp"
	"strings"
	"time"
)

type Role string

const (
	RolePlayer Role = "player"
	RoleAdmin  Role = "admin"
)

var (
	ErrUserExists      = errors.New("tên đăng nhập đã tồn tại")
	ErrUserNotFound    = errors.New("không tìm thấy tài khoản")
	ErrInvalidCreds    = errors.New("sai tên đăng nhập hoặc mật khẩu")
	ErrInvalidUsername = errors.New("tên đăng nhập gồm 3–24 ký tự (chữ, số, _)")
	ErrInvalidPassword = errors.New("mật khẩu phải từ 4 ký tự trở lên")
	ErrUnauthorized    = errors.New("vui lòng đăng nhập")
)

var usernameRe = regexp.MustCompile(`^[a-z0-9_]{3,24}$`)

type User struct {
	Username     string    `json:"username" bson:"_id"`
	PasswordHash string    `json:"-" bson:"passwordHash"`
	Role         Role      `json:"role" bson:"role"`
	CreatedAt    time.Time `json:"createdAt" bson:"createdAt"`
}

func NormalizeUsername(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

func ValidateCredentials(username, password string) (string, error) {
	u := NormalizeUsername(username)
	if !usernameRe.MatchString(u) {
		return "", ErrInvalidUsername
	}
	if len(password) < 4 || len(password) > 72 {
		return "", ErrInvalidPassword
	}
	return u, nil
}
