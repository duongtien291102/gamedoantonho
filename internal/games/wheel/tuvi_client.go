package wheel

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// TuviIssuer requests a real one-time gift code from tuvi.hoangvien.io.vn.
type TuviIssuer interface {
	IssueCode(ctx context.Context, username string) (string, error)
}

type TuviHTTPClient struct {
	baseURL string
	secret  string
	client  *http.Client
}

func NewTuviHTTPClient(baseURL, secret string) *TuviHTTPClient {
	return &TuviHTTPClient{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		secret:  strings.TrimSpace(secret),
		client:  &http.Client{Timeout: 5 * time.Second},
	}
}

func (c *TuviHTTPClient) IssueCode(ctx context.Context, username string) (string, error) {
	if c == nil || c.baseURL == "" || c.secret == "" {
		return "", errors.New("tuvi client chưa được cấu hình")
	}
	payload, err := json.Marshal(map[string]string{
		"username": username,
	})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/api/internal/gift-codes/wheel", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Wheel-Secret", c.secret)

	resp, err := c.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("tuvi API trả HTTP %d", resp.StatusCode)
	}

	var out struct {
		Code string `json:"code"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	code := strings.TrimSpace(out.Code)
	if code == "" {
		return "", errors.New("tuvi API không trả về mã")
	}
	return code, nil
}
