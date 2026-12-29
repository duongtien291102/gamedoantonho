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

type TuviIssuedCode struct {
	Code      string
	ExpiresAt string
	URL       string
}

// TuviIssuer requests a real one-time gift code from tuvi.hoangvien.io.vn.
type TuviIssuer interface {
	IssueCode(ctx context.Context, username, spinID string) (TuviIssuedCode, error)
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

func (c *TuviHTTPClient) IssueCode(ctx context.Context, username, spinID string) (TuviIssuedCode, error) {
	if c == nil || c.baseURL == "" || c.secret == "" {
		return TuviIssuedCode{}, errors.New("tuvi client chưa được cấu hình")
	}
	body := map[string]string{
		"username": username,
	}
	if spinID != "" {
		body["spinId"] = spinID
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return TuviIssuedCode{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/api/internal/gift-codes/wheel", bytes.NewReader(payload))
	if err != nil {
		return TuviIssuedCode{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Wheel-Secret", c.secret)
	if spinID != "" {
		req.Header.Set("X-Idempotency-Key", spinID)
	}

	resp, err := c.client.Do(req)
	if err != nil {
		return TuviIssuedCode{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return TuviIssuedCode{}, fmt.Errorf("tuvi API trả HTTP %d", resp.StatusCode)
	}

	var out struct {
		Code      string `json:"code"`
		ExpiresAt string `json:"expiresAt"`
		URL       string `json:"url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return TuviIssuedCode{}, err
	}
	code := strings.TrimSpace(out.Code)
	if code == "" {
		return TuviIssuedCode{}, errors.New("tuvi API không trả về mã")
	}
	return TuviIssuedCode{
		Code:      code,
		ExpiresAt: strings.TrimSpace(out.ExpiresAt),
		URL:       strings.TrimSpace(out.URL),
	}, nil
}
