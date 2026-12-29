package wheel

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"math/big"
	"sync"
	"time"

	"github.com/duongtien291102/gamedoantonho/internal/core/wallet"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

const SpinCost int64 = 2000

var ErrClaimNotFound = errors.New("không tìm thấy phần thưởng")

type Prize struct {
	Index  int    `json:"index"`
	ID     string `json:"id"`
	Label  string `json:"label"`
	Type   string `json:"type"` // "cash" | "miss" | "tuvi" | "coins"
	Amount int64  `json:"amount"`
	Weight int    `json:"weight"`
	Color  string `json:"color"`
}

var Prizes = []Prize{
	{Index: 0, ID: "cash_10k", Label: "10K", Type: "cash", Amount: 10000, Weight: 5, Color: "#dc2626"},
	{Index: 1, ID: "miss", Label: "Chúc may mắn lần sau", Type: "miss", Amount: 0, Weight: 25, Color: "#291c17"},
	{Index: 2, ID: "tuvi_free", Label: "Xem 1 lá tử vi Free", Type: "tuvi", Amount: 1, Weight: 15, Color: "#7c3aed"},
	{Index: 3, ID: "coin_1k", Label: "+1.000 xu", Type: "coins", Amount: 1000, Weight: 20, Color: "#059669"},
	{Index: 4, ID: "coin_5k", Label: "+5.000 xu", Type: "coins", Amount: 5000, Weight: 18, Color: "#0284c7"},
	{Index: 5, ID: "coin_10k", Label: "+10.000 xu", Type: "coins", Amount: 10000, Weight: 12, Color: "#d97706"},
}

type SpinRecord struct {
	ID          int64     `json:"id" bson:"spinId"`
	Username    string    `json:"username" bson:"username"`
	DayKey      string    `json:"dayKey" bson:"dayKey"`
	UsedFree    bool      `json:"usedFree" bson:"usedFree"`
	Cost        int64     `json:"cost" bson:"cost"`
	PrizeIndex  int       `json:"prizeIndex" bson:"prizeIndex"`
	PrizeID     string    `json:"prizeId" bson:"prizeId"`
	PrizeLabel  string    `json:"prizeLabel" bson:"prizeLabel"`
	PrizeType   string    `json:"prizeType" bson:"prizeType"`
	Amount      int64     `json:"amount" bson:"amount"`
	VoucherCode string    `json:"voucherCode,omitempty" bson:"voucherCode,omitempty"`
	Status      string    `json:"status,omitempty" bson:"status,omitempty"` // "" | "pending" | "delivered"
	CreatedAt   time.Time `json:"createdAt" bson:"createdAt"`
}

type Store interface {
	HasFreeSpinToday(ctx context.Context, username, dayKey string) (bool, error)
	SaveSpin(ctx context.Context, rec SpinRecord) (SpinRecord, error)
	ListByUser(ctx context.Context, username string, limit int) ([]SpinRecord, error)
	ListSpecialClaims(ctx context.Context, limit int) ([]SpinRecord, error)
	MarkDelivered(ctx context.Context, id int64) (SpinRecord, error)
}

func TodayVNKey() string {
	loc := time.FixedZone("Asia/Ho_Chi_Minh", 7*3600)
	return time.Now().In(loc).Format("2006-01-02")
}

func pickWeightedPrize() (Prize, error) {
	total := 0
	for _, p := range Prizes {
		total += p.Weight
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(total)))
	if err != nil {
		return Prize{}, err
	}
	r := int(n.Int64())
	acc := 0
	for _, p := range Prizes {
		acc += p.Weight
		if r < acc {
			return p, nil
		}
	}
	return Prizes[1], nil
}

func generateVoucher(prefix string) string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 6)
	max := big.NewInt(int64(len(chars)))
	for i := range b {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			b[i] = chars[i%len(chars)]
			continue
		}
		b[i] = chars[n.Int64()]
	}
	return prefix + "-" + string(b)
}

// Engine handles atomic wheel spins and rewards.
type Engine struct {
	mu         sync.Mutex
	wallet     wallet.Store
	txs        wallet.TxStore
	store      Store
	tuviIssuer TuviIssuer
}

func (e *Engine) SetTuviIssuer(issuer TuviIssuer) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.tuviIssuer = issuer
}

func NewEngine(w wallet.Store, txs wallet.TxStore, s Store) *Engine {
	if s == nil {
		s = NewMemoryStore()
	}
	return &Engine{wallet: w, txs: txs, store: s}
}

type SpinResult struct {
	Record        SpinRecord `json:"record"`
	Balance       int64      `json:"balance"`
	FreeAvailable bool       `json:"freeAvailable"`
}

func (e *Engine) Status(ctx context.Context, username string) (freeAvail bool, bal int64, spins []SpinRecord, claims []SpinRecord, err error) {
	dayKey := TodayVNKey()
	freeAvail, err = e.store.HasFreeSpinToday(ctx, username, dayKey)
	if err != nil {
		return false, 0, nil, nil, err
	}
	bal, err = e.wallet.Balance(ctx, username)
	if err != nil {
		return false, 0, nil, nil, err
	}
	all, err := e.store.ListByUser(ctx, username, 30)
	if err != nil {
		return false, 0, nil, nil, err
	}
	spins = make([]SpinRecord, 0, len(all))
	claims = make([]SpinRecord, 0)
	for _, r := range all {
		spins = append(spins, r)
		if r.PrizeType == "cash" || r.PrizeType == "tuvi" {
			claims = append(claims, r)
		}
	}
	return freeAvail, bal, spins, claims, nil
}

func (e *Engine) Spin(ctx context.Context, username string) (SpinResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	dayKey := TodayVNKey()
	hasFree, err := e.store.HasFreeSpinToday(ctx, username, dayKey)
	if err != nil {
		return SpinResult{}, err
	}

	var cost int64
	var bal int64
	if !hasFree {
		cost = SpinCost
		bal, err = e.wallet.Debit(ctx, username, cost)
		if err != nil {
			return SpinResult{}, err
		}
		if e.txs != nil {
			_, _ = e.txs.Record(ctx, wallet.Transaction{
				Admin:        "system",
				Target:       username,
				Amount:       -cost,
				BalanceAfter: bal,
				Note:         "Quay Vòng Quay May Mắn",
			})
		}
	} else {
		bal, err = e.wallet.Balance(ctx, username)
		if err != nil {
			return SpinResult{}, err
		}
	}

	prize, err := pickWeightedPrize()
	if err != nil {
		if cost > 0 {
			_, _ = e.wallet.Credit(context.Background(), username, cost)
		}
		return SpinResult{}, err
	}

	voucher := ""
	status := ""
	if prize.Type == "coins" && prize.Amount > 0 {
		bal, err = e.wallet.Credit(ctx, username, prize.Amount)
		if err == nil && e.txs != nil {
			_, _ = e.txs.Record(ctx, wallet.Transaction{
				Admin:        "system",
				Target:       username,
				Amount:       prize.Amount,
				BalanceAfter: bal,
				Note:         fmt.Sprintf("Trúng Vòng Quay (%s)", prize.Label),
			})
		}
	} else if prize.Type == "cash" {
		voucher = generateVoucher("CASH")
		status = "pending"
	} else if prize.Type == "tuvi" {
		if e.tuviIssuer != nil {
			spinID := generateVoucher("SPIN")
			spinID = fmt.Sprintf("hv-%s-%s", dayKey, spinID)
			if issued, err := e.tuviIssuer.IssueCode(ctx, username, spinID); err == nil && issued.Code != "" {
				voucher = issued.Code
				status = "delivered"
			} else {
				log.Printf("[wheel] không thể sinh mã tự động từ tuvi.hoangvien.io.vn cho user=%s spinId=%s: %v", username, spinID, err)
			}
		}
		if voucher == "" {
			voucher = generateVoucher("TUVI")
			status = "pending"
		}
	}

	rec := SpinRecord{
		Username:    username,
		DayKey:      dayKey,
		UsedFree:    hasFree,
		Cost:        cost,
		PrizeIndex:  prize.Index,
		PrizeID:     prize.ID,
		PrizeLabel:  prize.Label,
		PrizeType:   prize.Type,
		Amount:      prize.Amount,
		VoucherCode: voucher,
		Status:      status,
		CreatedAt:   time.Now().UTC(),
	}

	saved, err := e.store.SaveSpin(ctx, rec)
	if err != nil {
		return SpinResult{Record: rec, Balance: bal, FreeAvailable: false}, nil
	}
	return SpinResult{
		Record:        saved,
		Balance:       bal,
		FreeAvailable: false,
	}, nil
}

// MemoryStore implements Store in memory.
type MemoryStore struct {
	mu     sync.Mutex
	nextID int64
	items  []SpinRecord
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{}
}

func (s *MemoryStore) HasFreeSpinToday(_ context.Context, username, dayKey string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, r := range s.items {
		if r.Username == username && r.DayKey == dayKey && r.UsedFree {
			return false, nil
		}
	}
	return true, nil
}

func (s *MemoryStore) SaveSpin(_ context.Context, rec SpinRecord) (SpinRecord, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.nextID++
	rec.ID = s.nextID
	s.items = append([]SpinRecord{rec}, s.items...)
	return rec, nil
}

func (s *MemoryStore) ListByUser(_ context.Context, username string, limit int) ([]SpinRecord, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SpinRecord, 0, limit)
	for _, r := range s.items {
		if r.Username == username {
			out = append(out, r)
			if len(out) >= limit {
				break
			}
		}
	}
	return out, nil
}

func (s *MemoryStore) ListSpecialClaims(_ context.Context, limit int) ([]SpinRecord, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SpinRecord, 0, limit)
	for _, r := range s.items {
		if r.PrizeType == "cash" || r.PrizeType == "tuvi" {
			out = append(out, r)
			if len(out) >= limit {
				break
			}
		}
	}
	return out, nil
}

func (s *MemoryStore) MarkDelivered(_ context.Context, id int64) (SpinRecord, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if s.items[i].ID == id {
			s.items[i].Status = "delivered"
			return s.items[i], nil
		}
	}
	return SpinRecord{}, ErrClaimNotFound
}

// MongoStore persists spins in MongoDB.
type MongoStore struct {
	coll *mongo.Collection
}

func NewMongoStore(ctx context.Context, db *mongo.Database) (*MongoStore, error) {
	coll := db.Collection("wheel_spins")
	_, err := coll.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "username", Value: 1}, {Key: "dayKey", Value: 1}, {Key: "usedFree", Value: 1}}},
		{Keys: bson.D{{Key: "spinId", Value: -1}}},
	})
	if err != nil {
		return nil, err
	}
	return &MongoStore{coll: coll}, nil
}

func (s *MongoStore) HasFreeSpinToday(ctx context.Context, username, dayKey string) (bool, error) {
	cnt, err := s.coll.CountDocuments(ctx, bson.M{
		"username": username,
		"dayKey":   dayKey,
		"usedFree": true,
	})
	if err != nil {
		return false, err
	}
	return cnt == 0, nil
}

func (s *MongoStore) SaveSpin(ctx context.Context, rec SpinRecord) (SpinRecord, error) {
	var last SpinRecord
	err := s.coll.FindOne(ctx, bson.M{}, options.FindOne().SetSort(bson.D{{Key: "spinId", Value: -1}})).Decode(&last)
	if err == nil {
		rec.ID = last.ID + 1
	} else {
		rec.ID = 1
	}
	if _, err := s.coll.InsertOne(ctx, rec); err != nil {
		return SpinRecord{}, err
	}
	return rec, nil
}

func (s *MongoStore) ListByUser(ctx context.Context, username string, limit int) ([]SpinRecord, error) {
	opts := options.Find().SetSort(bson.D{{Key: "spinId", Value: -1}}).SetLimit(int64(limit))
	cur, err := s.coll.Find(ctx, bson.M{"username": username}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var out []SpinRecord
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	if out == nil {
		out = []SpinRecord{}
	}
	return out, nil
}

func (s *MongoStore) ListSpecialClaims(ctx context.Context, limit int) ([]SpinRecord, error) {
	opts := options.Find().SetSort(bson.D{{Key: "spinId", Value: -1}}).SetLimit(int64(limit))
	cur, err := s.coll.Find(ctx, bson.M{"prizeType": bson.M{"$in": []string{"cash", "tuvi"}}}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var out []SpinRecord
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	if out == nil {
		out = []SpinRecord{}
	}
	return out, nil
}

func (s *MongoStore) MarkDelivered(ctx context.Context, id int64) (SpinRecord, error) {
	var updated SpinRecord
	err := s.coll.FindOneAndUpdate(
		ctx,
		bson.M{"spinId": id},
		bson.M{"$set": bson.M{"status": "delivered"}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updated)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return SpinRecord{}, ErrClaimNotFound
		}
		return SpinRecord{}, err
	}
	return updated, nil
}
