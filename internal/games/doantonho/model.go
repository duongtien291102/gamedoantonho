package doantonho

import "time"

type Side string

const (
	SideSmall Side = "nho" // Tổng 3 xúc xắc từ 3 đến 10
	SideBig   Side = "to"  // Tổng 3 xúc xắc từ 11 đến 18
)

type PlayRequest struct {
	Choice Side  `json:"choice"`
	Bet    int64 `json:"bet"`
}

type RoundResult struct {
	ID        int64     `json:"id" bson:"roundId"`
	PlayerID  string    `json:"-" bson:"playerId"`
	Choice    Side      `json:"choice" bson:"choice"`
	Bet       int64     `json:"bet" bson:"bet"`
	Dice      [3]int    `json:"dice" bson:"dice"`
	Total     int       `json:"total" bson:"total"`
	Outcome   Side      `json:"outcome" bson:"outcome"`
	Won       bool      `json:"won" bson:"won"`
	Payout    int64     `json:"payout" bson:"payout"`
	Balance   int64     `json:"balance" bson:"balance"`
	CreatedAt time.Time `json:"createdAt" bson:"createdAt"`
}
