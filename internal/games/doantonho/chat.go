package doantonho

import (
	"errors"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const maxChatMessages = 50

var (
	ErrInvalidChatMessage = errors.New("nội dung chat từ 1 đến 200 ký tự")
	ErrInappropriateChat  = errors.New("tin nhắn chứa từ ngữ không phù hợp")
)

var blockedChatTerms = []string{
	"đụ", "địt", "lồn", "cặc", "buồi", "đéo", "đmm", "vcl", "vkl", "cc",
	"fuck", "shit", "bitch", "asshole", "bastard",
}

func containsBlockedTerm(msg string) bool {
	lower := strings.ToLower(msg)
	fields := strings.FieldsFunc(lower, func(r rune) bool {
		return r == ' ' || r == '\t' || r == '\n' || r == '.' || r == ',' || r == '!' || r == '?' || r == ';' || r == ':' || r == '-' || r == '_'
	})
	for _, w := range fields {
		for _, bad := range blockedChatTerms {
			if w == bad {
				return true
			}
		}
	}
	return false
}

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
	if containsBlockedTerm(msg) {
		return ChatMessage{}, ErrInappropriateChat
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

func (h *ChatHub) Delete(id int64) bool {
	h.mu.Lock()
	defer h.mu.Unlock()

	for i, m := range h.messages {
		if m.ID == id {
			h.messages = append(h.messages[:i], h.messages[i+1:]...)
			return true
		}
	}
	return false
}

func (h *ChatHub) List() []ChatMessage {
	h.mu.RLock()
	defer h.mu.RUnlock()

	out := make([]ChatMessage, len(h.messages))
	copy(out, h.messages)
	return out
}
