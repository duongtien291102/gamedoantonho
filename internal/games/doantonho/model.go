package doantonho

import "time"

type Side string

const (
	SideSmall Side = "nho" // Alias cũ: tổng 3–10
	SideBig   Side = "to"  // Alias cũ: tổng 11–18
	SideXiu   Side = "xiu" // Tổng 4–10 (không bão)
	SideTai   Side = "tai" // Tổng 11–17 (không bão)
	SideBao   Side = "bao" // 3 viên giống nhau
)

type PlayRequest struct {
	// Định dạng cũ (tương thích ngược)
	Choice Side  `json:"choice,omitempty"`
	Bet    int64 `json:"bet,omitempty"`
	// Định dạng mới (đa cửa cược Sic Bo / Tài Xỉu)
	Bets []BetItem `json:"bets,omitempty"`
}

type RoundResult struct {
	ID        int64        `json:"id" bson:"roundId"`
	PlayerID  string       `json:"-" bson:"playerId"`
	Choice    Side         `json:"choice" bson:"choice"`
	Bet       int64        `json:"bet" bson:"bet"`
	TotalBet  int64        `json:"totalBet" bson:"totalBet"`
	Bets      []BetOutcome `json:"bets" bson:"bets"`
	Dice      [3]int       `json:"dice" bson:"dice"`
	Total     int          `json:"total" bson:"total"`
	IsTriple  bool         `json:"isTriple" bson:"isTriple"`
	Outcome   Side         `json:"outcome" bson:"outcome"`
	Won       bool         `json:"won" bson:"won"`
	Payout    int64        `json:"payout" bson:"payout"`
	Balance   int64        `json:"balance" bson:"balance"`
	CreatedAt time.Time    `json:"createdAt" bson:"createdAt"`
}

type RoadmapPoint struct {
	ID       int64 `json:"id"`
	Total    int   `json:"total"`
	Outcome  Side  `json:"outcome"`
	IsTriple bool  `json:"isTriple"`
}

type StatsResponse struct {
	TaiCount    int            `json:"taiCount"`
	XiuCount    int            `json:"xiuCount"`
	BaoCount    int            `json:"baoCount"`
	TotalRounds int            `json:"totalRounds"`
	WinCount    int            `json:"winCount"`
	WinRate     int            `json:"winRate"`
	BestStreak  int            `json:"bestStreak"`
	Roadmap     []RoadmapPoint `json:"roadmap"`
}
