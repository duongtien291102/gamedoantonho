package doantonho

import (
	"fmt"
	"strconv"
	"strings"
)

// BetItem đại diện một cửa cược do người chơi đặt trong một phiên.
type BetItem struct {
	Type   string `json:"type" bson:"type"`
	Amount int64  `json:"amount" bson:"amount"`
}

// BetOutcome là kết quả thắng/thua của từng cửa cược sau khi mở bát.
type BetOutcome struct {
	Type   string `json:"type" bson:"type"`
	Amount int64  `json:"amount" bson:"amount"`
	Won    bool   `json:"won" bson:"won"`
	Payout int64  `json:"payout" bson:"payout"`
}

// totalOdds là hệ số thưởng (tổng nhận về gồm cả gốc) cho cửa Tổng điểm 4–17.
var totalOdds = map[int]int64{
	4: 61, 17: 61, // 60:1
	5: 31, 16: 31, // 30:1
	6: 19, 15: 19, // 18:1
	7: 13, 14: 13, // 12:1
	8: 9, 13: 9, // 8:1
	9: 7, 10: 7, 11: 7, 12: 7, // 6:1
}

// NormalizeBetType chuẩn hóa alias cũ (to/nho) sang tên chuẩn (tai/xiu).
func NormalizeBetType(t string) string {
	t = strings.ToLower(strings.TrimSpace(t))
	switch t {
	case "to":
		return "tai"
	case "nho":
		return "xiu"
	default:
		return t
	}
}

// ValidateBetType kiểm tra mã cửa cược có hợp lệ trên bảng Sic Bo / Tài Xỉu hay không.
func ValidateBetType(t string) bool {
	t = NormalizeBetType(t)
	switch t {
	case "tai", "xiu", "chan", "le", "bao_any":
		return true
	}

	if strings.HasPrefix(t, "triple_") || strings.HasPrefix(t, "double_") || strings.HasPrefix(t, "single_") {
		n, err := parseDieSuffix(t)
		return err == nil && n >= 1 && n <= 6
	}

	if strings.HasPrefix(t, "total_") {
		n, err := strconv.Atoi(strings.TrimPrefix(t, "total_"))
		if err != nil {
			return false
		}
		_, ok := totalOdds[n]
		return ok
	}

	if strings.HasPrefix(t, "pair_") {
		a, b, ok := parsePair(t)
		return ok && a >= 1 && a < b && b <= 6
	}

	return false
}

// EvaluateBet tính kết quả thắng/thua và tổng xu trả về (đã gồm gốc) cho 1 cửa cược.
func EvaluateBet(t string, amount int64, dice [3]int) (bool, int64) {
	t = NormalizeBetType(t)
	total := dice[0] + dice[1] + dice[2]
	isTriple := dice[0] == dice[1] && dice[1] == dice[2]

	switch t {
	case "tai":
		if !isTriple && total >= 11 && total <= 17 {
			return true, amount * 2
		}
		return false, 0
	case "xiu":
		if !isTriple && total >= 4 && total <= 10 {
			return true, amount * 2
		}
		return false, 0
	case "chan":
		if !isTriple && total%2 == 0 {
			return true, amount * 2
		}
		return false, 0
	case "le":
		if !isTriple && total%2 == 1 {
			return true, amount * 2
		}
		return false, 0
	case "bao_any":
		if isTriple {
			return true, amount * 31
		}
		return false, 0
	}

	if strings.HasPrefix(t, "triple_") {
		n, err := parseDieSuffix(t)
		if err == nil && isTriple && dice[0] == n {
			return true, amount * 181
		}
		return false, 0
	}

	if strings.HasPrefix(t, "double_") {
		n, err := parseDieSuffix(t)
		if err == nil && countDie(dice, n) >= 2 {
			return true, amount * 11
		}
		return false, 0
	}

	if strings.HasPrefix(t, "total_") {
		n, err := strconv.Atoi(strings.TrimPrefix(t, "total_"))
		if err == nil && total == n {
			if mult, ok := totalOdds[n]; ok {
				return true, amount * mult
			}
		}
		return false, 0
	}

	if strings.HasPrefix(t, "pair_") {
		a, b, ok := parsePair(t)
		if ok && countDie(dice, a) >= 1 && countDie(dice, b) >= 1 {
			return true, amount * 6
		}
		return false, 0
	}

	if strings.HasPrefix(t, "single_") {
		n, err := parseDieSuffix(t)
		if err == nil {
			c := countDie(dice, n)
			if c > 0 {
				return true, amount * int64(c+1)
			}
		}
		return false, 0
	}

	return false, 0
}

func parseDieSuffix(t string) (int, error) {
	parts := strings.SplitN(t, "_", 2)
	if len(parts) != 2 {
		return 0, fmt.Errorf("invalid die suffix")
	}
	return strconv.Atoi(parts[1])
}

func parsePair(t string) (int, int, bool) {
	parts := strings.Split(t, "_")
	if len(parts) != 3 {
		return 0, 0, false
	}
	a, err1 := strconv.Atoi(parts[1])
	b, err2 := strconv.Atoi(parts[2])
	if err1 != nil || err2 != nil {
		return 0, 0, false
	}
	return a, b, true
}

func countDie(dice [3]int, face int) int {
	c := 0
	for _, d := range dice {
		if d == face {
			c++
		}
	}
	return c
}
