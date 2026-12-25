package doantonho

import (
	"context"
	"crypto/rand"
	"errors"
	"math/big"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
)

var (
	ErrInvalidChoice = errors.New("lựa chọn không hợp lệ")
	ErrTooManyBets   = errors.New("tối đa 100 cửa cược mỗi phiên")
)

const maxBetsPerRound = 100

type Roller func() ([3]int, error)

type Engine struct {
	wallet wallet.Store
	rounds RoundStore
	roll   Roller
}

func NewEngine(w wallet.Store, rounds RoundStore) *Engine {
	if rounds == nil {
		rounds = NewMemoryRoundStore()
	}
	return &Engine{
		wallet: w,
		rounds: rounds,
		roll:   cryptoRoll3Dice,
	}
}

func NewEngineWithRoller(w wallet.Store, rounds RoundStore, roll Roller) *Engine {
	e := NewEngine(w, rounds)
	e.roll = roll
	return e
}

func (e *Engine) Play(ctx context.Context, playerID string, req PlayRequest) (RoundResult, error) {
	items, err := normalizePlayBets(req)
	if err != nil {
		return RoundResult{}, err
	}

	var totalBet int64
	for _, b := range items {
		totalBet += b.Amount
	}

	balAfterBet, err := e.wallet.Debit(ctx, playerID, totalBet)
	if err != nil {
		return RoundResult{}, err
	}

	dice, err := e.roll()
	if err != nil {
		_, _ = e.wallet.Credit(context.Background(), playerID, totalBet)
		return RoundResult{}, err
	}

	total := dice[0] + dice[1] + dice[2]
	isTriple := dice[0] == dice[1] && dice[1] == dice[2]
	outcome := ClassifyDice(dice)

	outcomes := make([]BetOutcome, 0, len(items))
	var totalPayout int64
	for _, b := range items {
		won, payout := EvaluateBet(b.Type, b.Amount, dice)
		totalPayout += payout
		outcomes = append(outcomes, BetOutcome{
			Type:   b.Type,
			Amount: b.Amount,
			Won:    won,
			Payout: payout,
		})
	}

	finalBalance := balAfterBet
	if totalPayout > 0 {
		finalBalance, err = e.wallet.Credit(ctx, playerID, totalPayout)
		if err != nil {
			return RoundResult{}, err
		}
	}

	res := RoundResult{
		PlayerID:  playerID,
		Choice:    Side(items[0].Type),
		Bet:       totalBet,
		TotalBet:  totalBet,
		Bets:      outcomes,
		Dice:      dice,
		Total:     total,
		IsTriple:  isTriple,
		Outcome:   outcome,
		Won:       totalPayout > 0,
		Payout:    totalPayout,
		Balance:   finalBalance,
		CreatedAt: time.Now().UTC(),
	}

	saved, err := e.rounds.Save(ctx, res)
	if err != nil {
		return res, nil
	}
	return saved, nil
}

func (e *Engine) History(ctx context.Context, playerID string) ([]RoundResult, error) {
	return e.rounds.ListByPlayer(ctx, playerID, defaultHistoryLimit)
}

func (e *Engine) Stats(ctx context.Context, playerID string) (StatsResponse, error) {
	items, err := e.rounds.ListByPlayer(ctx, playerID, 100)
	if err != nil {
		return StatsResponse{}, err
	}

	st := StatsResponse{
		TotalRounds: len(items),
		Roadmap:     make([]RoadmapPoint, 0, len(items)),
	}

	// items đang sắp xếp mới nhất -> cũ nhất; tính streak theo thứ tự cũ -> mới.
	currentStreak := 0
	for i := len(items) - 1; i >= 0; i-- {
		r := items[i]
		isTriple := r.IsTriple || (r.Dice[0] == r.Dice[1] && r.Dice[1] == r.Dice[2])
		out := r.Outcome
		if isTriple {
			out = SideBao
			st.BaoCount++
		} else if out == SideTai || out == SideBig || r.Total >= 11 {
			out = SideTai
			st.TaiCount++
		} else {
			out = SideXiu
			st.XiuCount++
		}

		if r.Won {
			st.WinCount++
			currentStreak++
			if currentStreak > st.BestStreak {
				st.BestStreak = currentStreak
			}
		} else {
			currentStreak = 0
		}

		st.Roadmap = append(st.Roadmap, RoadmapPoint{
			ID:       r.ID,
			Total:    r.Total,
			Outcome:  out,
			IsTriple: isTriple,
		})
	}

	if st.TotalRounds > 0 {
		st.WinRate = (st.WinCount * 100) / st.TotalRounds
	}
	return st, nil
}

func normalizePlayBets(req PlayRequest) ([]BetItem, error) {
	var raw []BetItem
	if len(req.Bets) > 0 {
		raw = req.Bets
	} else if req.Choice != "" {
		raw = []BetItem{{Type: string(req.Choice), Amount: req.Bet}}
	}

	if len(raw) == 0 {
		return nil, ErrInvalidChoice
	}
	if len(raw) > maxBetsPerRound {
		return nil, ErrTooManyBets
	}

	out := make([]BetItem, 0, len(raw))
	for _, b := range raw {
		norm := NormalizeBetType(b.Type)
		if !ValidateBetType(norm) {
			return nil, ErrInvalidChoice
		}
		if b.Amount <= 0 {
			return nil, wallet.ErrInvalidAmount
		}
		out = append(out, BetItem{Type: norm, Amount: b.Amount})
	}
	return out, nil
}

// ClassifyTotal giữ tương thích với luật đơn giản trước đây.
func ClassifyTotal(total int) Side {
	if total >= 11 {
		return SideBig
	}
	return SideSmall
}

// ClassifyDice phân loại chuẩn Tài Xỉu / Sic Bo (Bão, Tài, Xỉu).
func ClassifyDice(dice [3]int) Side {
	if dice[0] == dice[1] && dice[1] == dice[2] {
		return SideBao
	}
	if dice[0]+dice[1]+dice[2] >= 11 {
		return SideTai
	}
	return SideXiu
}

func cryptoRoll3Dice() ([3]int, error) {
	var dice [3]int
	six := big.NewInt(6)
	for i := range dice {
		n, err := rand.Int(rand.Reader, six)
		if err != nil {
			return dice, err
		}
		dice[i] = int(n.Int64()) + 1
	}
	return dice, nil
}
