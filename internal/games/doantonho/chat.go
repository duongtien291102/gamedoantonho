package doantonho

import (
	"errors"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const maxChatMessages = 50

var ErrInvalidChatMessage = errors.New("nội dung chat từ 1 đến 200 ký tự")

type ChatMessage struct {
	ID        int64     `json:"id"`
	Username  string    `json:"username"`
	Message   string    `json:"message"`
	CreatedAt time.Time `json:"createdAt"`
}

type ChatHub struct {
	mu       sync.RWMutex
	nextID   int64
	messages []ChatMessage
}

func NewChatHub() *ChatHub {
	h := &ChatHub{
		messages: make([]ChatMessage, 0, maxChatMessages),
	}
	now := time.Now().UTC()
	seed := []ChatMessage{
		{ID: 1, Username: "thuylinh", Message: "Cầu đang bệt Tài đẹp quá mọi người ơi!", CreatedAt: now.Add(-3 * time.Minute)},
		{ID: 2, Username: "quochung", Message: "Theo nhẹ cửa Tài lấy lộc nào.", CreatedAt: now.Add(-2 * time.Minute)},
		{ID: 3, Username: "hoangnam", Message: "Phiên này dễ về 14 điểm lắm!", CreatedAt: now.Add(-1 * time.Minute)},
	}
	h.messages = append(h.messages, seed...)
	h.nextID = int64(len(seed))
	return h
}

func (h *ChatHub) Post(username, raw string) (ChatMessage, error) {
	msg := strings.TrimSpace(raw)
	runeCount := utf8.RuneCountInString(msg)
	if runeCount == 0 || runeCount > 200 {
		return ChatMessage{}, ErrInvalidChatMessage
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	h.nextID++
	item := ChatMessage{
		ID:        h.nextID,
		Username:  username,
		Message:   msg,
		CreatedAt: time.Now().UTC(),
	}
	h.messages = append(h.messages, item)
	if len(h.messages) > maxChatMessages {
		h.messages = h.messages[len(h.messages)-maxChatMessages:]
	}
	return item, nil
}

func (h *ChatHub) List() []ChatMessage {
	h.mu.RLock()
	defer h.mu.RUnlock()

	out := make([]ChatMessage, len(h.messages))
	copy(out, h.messages)
	return out
}
