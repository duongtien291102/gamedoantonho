package rooms

import (
	"crypto/rand"
	"errors"
	"math/big"
	"sort"
)

// Card represents a standard 52-card playing card.
// Rank: 1=A, 2..10, 11=J, 12=Q, 13=K. Suit: "spade" | "club" | "diamond" | "heart".
type Card struct {
	ID   int    `json:"id"`
	Rank int    `json:"rank"`
	Suit string `json:"suit"`
}

// CardTableState holds server-authoritative state for a 2–4 player hidden-hand card game.
// Never serialize Hands directly to clients; always use PublicView(viewerSeat).
type CardTableState struct {
	GameID      string   `json:"gameId"`
	Seats       []string `json:"seats"`
	Hands       [][]Card `json:"-"`
	CenterCards []Card   `json:"centerCards"`
	TurnSeat    int      `json:"turnSeat"`
	OwnerSeat   int      `json:"ownerSeat"` // seat that played the current center trick (-1 if free lead)
	Passed      []bool   `json:"passed"`
	FinishOrder []int    `json:"finishOrder"`
	Phase       string   `json:"phase"` // "playing" | "ended"
}

// CardSeatPublic is the sanitized per-seat view safe to broadcast to a specific viewer.
type CardSeatPublic struct {
	Seat      int    `json:"seat"`
	User      string `json:"user"`
	CardCount int    `json:"cardCount"`
	Hand      []Card `json:"hand,omitempty"`
	Passed    bool   `json:"passed"`
	Finished  bool   `json:"finished"`
}

// CardTablePublicView is the viewer-scoped snapshot preventing opponents' cards from leaking.
type CardTablePublicView struct {
	GameID      string           `json:"gameId"`
	Phase       string           `json:"phase"`
	TurnSeat    int              `json:"turnSeat"`
	OwnerSeat   int              `json:"ownerSeat"`
	CenterCards []Card           `json:"centerCards"`
	FinishOrder []int            `json:"finishOrder"`
	Seats       []CardSeatPublic `json:"seats"`
}

var cardSuits = []string{"spade", "club", "diamond", "heart"}

// NewShuffledDeck returns a 52-card deck shuffled using crypto/rand.
func NewShuffledDeck() []Card {
	deck := make([]Card, 0, 52)
	id := 1
	for _, s := range cardSuits {
		for r := 1; r <= 13; r++ {
			deck = append(deck, Card{ID: id, Rank: r, Suit: s})
			id++
		}
	}
	for i := len(deck) - 1; i > 0; i-- {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(i+1)))
		if err != nil {
			continue
		}
		j := int(n.Int64())
		deck[i], deck[j] = deck[j], deck[i]
	}
	return deck
}

// DealCardTable creates a fresh hidden-hand table dealing `cardsPerPlayer` cards to each seat.
func DealCardTable(gameID string, seatUsers []string, cardsPerPlayer int) (*CardTableState, error) {
	n := len(seatUsers)
	if n < 2 || n > 4 {
		return nil, errors.New("card table requires 2 to 4 players")
	}
	if cardsPerPlayer < 1 || cardsPerPlayer*n > 52 {
		return nil, errors.New("invalid cardsPerPlayer for deck size")
	}
	deck := NewShuffledDeck()
	hands := make([][]Card, n)
	for i := 0; i < n; i++ {
		start := i * cardsPerPlayer
		h := make([]Card, cardsPerPlayer)
		copy(h, deck[start:start+cardsPerPlayer])
		hands[i] = h
	}
	return &CardTableState{
		GameID:      gameID,
		Seats:       append([]string(nil), seatUsers...),
		Hands:       hands,
		CenterCards: []Card{},
		TurnSeat:    0,
		OwnerSeat:   -1,
		Passed:      make([]bool, n),
		FinishOrder: []int{},
		Phase:       "playing",
	}, nil
}

// PublicView returns a copy containing ONLY viewerSeat's private hand.
func (t *CardTableState) PublicView(viewerSeat int) CardTablePublicView {
	seats := make([]CardSeatPublic, len(t.Seats))
	for i, u := range t.Seats {
		finished := len(t.Hands[i]) == 0
		sp := CardSeatPublic{
			Seat:      i,
			User:      u,
			CardCount: len(t.Hands[i]),
			Passed:    t.Passed[i],
			Finished:  finished,
		}
		if i == viewerSeat && len(t.Hands[i]) > 0 {
			own := make([]Card, len(t.Hands[i]))
			copy(own, t.Hands[i])
			sort.Slice(own, func(a, b int) bool { return own[a].ID < own[b].ID })
			sp.Hand = own
		}
		seats[i] = sp
	}
	center := make([]Card, len(t.CenterCards))
	copy(center, t.CenterCards)
	return CardTablePublicView{
		GameID:      t.GameID,
		Phase:       t.Phase,
		TurnSeat:    t.TurnSeat,
		OwnerSeat:   t.OwnerSeat,
		CenterCards: center,
		FinishOrder: append([]int(nil), t.FinishOrder...),
		Seats:       seats,
	}
}

// ConsumeCards removes cardIDs from seat's hand only if seat owns all of them.
func (t *CardTableState) ConsumeCards(seat int, cardIDs []int) ([]Card, error) {
	if t.Phase != "playing" {
		return nil, errors.New("game is not in playing phase")
	}
	if seat != t.TurnSeat {
		return nil, errors.New("not your turn")
	}
	if len(cardIDs) == 0 {
		return nil, errors.New("no cards selected")
	}
	byID := make(map[int]Card, len(t.Hands[seat]))
	for _, c := range t.Hands[seat] {
		byID[c.ID] = c
	}
	seen := make(map[int]bool, len(cardIDs))
	played := make([]Card, 0, len(cardIDs))
	for _, id := range cardIDs {
		if seen[id] {
			return nil, errors.New("duplicate card id")
		}
		c, ok := byID[id]
		if !ok {
			return nil, errors.New("card not in player hand")
		}
		seen[id] = true
		played = append(played, c)
	}
	remaining := make([]Card, 0, len(t.Hands[seat])-len(played))
	for _, c := range t.Hands[seat] {
		if !seen[c.ID] {
			remaining = append(remaining, c)
		}
	}
	t.Hands[seat] = remaining
	t.CenterCards = played
	t.OwnerSeat = seat
	if len(remaining) == 0 {
		t.FinishOrder = append(t.FinishOrder, seat)
	}
	t.advanceTurn(false)
	return played, nil
}

// Pass skips the current seat's turn; resets the trick when all other active seats have passed.
func (t *CardTableState) Pass(seat int) error {
	if t.Phase != "playing" {
		return errors.New("game is not in playing phase")
	}
	if seat != t.TurnSeat {
		return errors.New("not your turn")
	}
	if t.OwnerSeat < 0 || t.OwnerSeat == seat {
		return errors.New("cannot pass on a free lead")
	}
	t.Passed[seat] = true
	t.advanceTurn(true)
	return nil
}

func (t *CardTableState) advanceTurn(checkTrickReset bool) {
	n := len(t.Seats)
	active := 0
	for i := 0; i < n; i++ {
		if len(t.Hands[i]) > 0 {
			active++
		}
	}
	if active <= 1 {
		t.Phase = "ended"
		for i := 0; i < n; i++ {
			if len(t.Hands[i]) > 0 {
				t.FinishOrder = append(t.FinishOrder, i)
			}
		}
		return
	}
	if checkTrickReset {
		nonPassed := 0
		for i := 0; i < n; i++ {
			if len(t.Hands[i]) > 0 && !t.Passed[i] {
				nonPassed++
			}
		}
		if nonPassed <= 1 {
			for i := range t.Passed {
				t.Passed[i] = false
			}
			t.CenterCards = []Card{}
			lead := t.OwnerSeat
			if lead < 0 || len(t.Hands[lead]) == 0 {
				lead = t.nextWithCards(t.TurnSeat)
			}
			t.OwnerSeat = -1
			t.TurnSeat = lead
			return
		}
	}
	for step := 1; step <= n; step++ {
		cand := (t.TurnSeat + step) % n
		if len(t.Hands[cand]) > 0 && !t.Passed[cand] {
			t.TurnSeat = cand
			return
		}
	}
}

func (t *CardTableState) nextWithCards(from int) int {
	n := len(t.Seats)
	for step := 1; step <= n; step++ {
		cand := (from + step) % n
		if len(t.Hands[cand]) > 0 {
			return cand
		}
	}
	return from
}
