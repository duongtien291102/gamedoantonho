package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

const (
	CookieName = "session_token"
	TokenTTL   = 7 * 24 * time.Hour
)

type Claims struct {
	Username string `json:"sub"`
	Role     Role   `json:"role"`
	Exp      int64  `json:"exp"`
}

type TokenManager struct {
	secret []byte
}

func NewTokenManager(secret string) *TokenManager {
	return &TokenManager{secret: []byte(secret)}
}

func (tm *TokenManager) Sign(username string, role Role) (string, error) {
	headerJSON := `{"alg":"HS256","typ":"JWT"}`
	payloadBytes, err := json.Marshal(Claims{
		Username: username,
		Role:     role,
		Exp:      time.Now().Add(TokenTTL).Unix(),
	})
	if err != nil {
		return "", err
	}

	hEnc := base64.RawURLEncoding.EncodeToString([]byte(headerJSON))
	pEnc := base64.RawURLEncoding.EncodeToString(payloadBytes)
	signingInput := hEnc + "." + pEnc

	sig := tm.hmacSHA256(signingInput)
	return signingInput + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

func (tm *TokenManager) Verify(token string) (Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return Claims{}, ErrUnauthorized
	}

	signingInput := parts[0] + "." + parts[1]
	sig, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return Claims{}, ErrUnauthorized
	}
	expected := tm.hmacSHA256(signingInput)
	if !hmac.Equal(sig, expected) {
		return Claims{}, ErrUnauthorized
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return Claims{}, ErrUnauthorized
	}

	var claims Claims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return Claims{}, ErrUnauthorized
	}
	if claims.Username == "" || time.Now().Unix() > claims.Exp {
		return Claims{}, errors.New("phiên đăng nhập đã hết hạn")
	}
	return claims, nil
}

func (tm *TokenManager) hmacSHA256(data string) []byte {
	mac := hmac.New(sha256.New, tm.secret)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}
