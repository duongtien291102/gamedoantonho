package wallet

import (
	"context"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Transaction struct {
	ID           int64     `json:"id" bson:"txId"`
	Admin        string    `json:"admin" bson:"admin"`
	Target       string    `json:"target" bson:"target"`
	Amount       int64     `json:"amount" bson:"amount"`
	Note         string    `json:"note" bson:"note"`
	BalanceAfter int64     `json:"balanceAfter" bson:"balanceAfter"`
	CreatedAt    time.Time `json:"createdAt" bson:"createdAt"`
}

type TxStore interface {
	Record(ctx context.Context, tx Transaction) (Transaction, error)
	ListRecent(ctx context.Context, limit int) ([]Transaction, error)
	ListByTarget(ctx context.Context, target string, limit int) ([]Transaction, error)
}

type MemoryTxStore struct {
	mu     sync.Mutex
	nextID int64
	items  []Transaction
}

func NewMemoryTxStore() *MemoryTxStore {
	return &MemoryTxStore{}
}

func (s *MemoryTxStore) Record(_ context.Context, tx Transaction) (Transaction, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.nextID++
	tx.ID = s.nextID
	if tx.CreatedAt.IsZero() {
		tx.CreatedAt = time.Now().UTC()
	}
	s.items = append([]Transaction{tx}, s.items...)
	if len(s.items) > 100 {
		s.items = s.items[:100]
	}
	return tx, nil
}

func (s *MemoryTxStore) ListRecent(_ context.Context, limit int) ([]Transaction, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if limit <= 0 || limit > len(s.items) {
		limit = len(s.items)
	}
	out := make([]Transaction, limit)
	copy(out, s.items[:limit])
	return out, nil
}

func (s *MemoryTxStore) ListByTarget(_ context.Context, target string, limit int) ([]Transaction, error) {
	if limit <= 0 {
		limit = 20
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	out := make([]Transaction, 0)
	for _, it := range s.items {
		if it.Target == target {
			out = append(out, it)
			if len(out) >= limit {
				break
			}
		}
	}
	return out, nil
}

type MongoTxStore struct {
	col      *mongo.Collection
	counters *mongo.Collection
}

func NewMongoTxStore(ctx context.Context, db *mongo.Database) (*MongoTxStore, error) {
	s := &MongoTxStore{
		col:      db.Collection("wallet_transactions"),
		counters: db.Collection("counters"),
	}

	idxCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_, err := s.col.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys: bson.D{{Key: "createdAt", Value: -1}},
	})
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (s *MongoTxStore) Record(ctx context.Context, tx Transaction) (Transaction, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var doc struct {
		Seq int64 `bson:"seq"`
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	if err := s.counters.FindOneAndUpdate(
		qCtx,
		bson.M{"_id": "wallet_tx_id"},
		bson.M{"$inc": bson.M{"seq": int64(1)}},
		opts,
	).Decode(&doc); err != nil {
		return Transaction{}, err
	}

	tx.ID = doc.Seq
	if tx.CreatedAt.IsZero() {
		tx.CreatedAt = time.Now().UTC()
	}
	if _, err := s.col.InsertOne(qCtx, tx); err != nil {
		return Transaction{}, err
	}
	return tx, nil
}

func (s *MongoTxStore) ListRecent(ctx context.Context, limit int) ([]Transaction, error) {
	if limit <= 0 {
		limit = 50
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(int64(limit))

	cur, err := s.col.Find(qCtx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)

	out := make([]Transaction, 0, limit)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *MongoTxStore) ListByTarget(ctx context.Context, target string, limit int) ([]Transaction, error) {
	if limit <= 0 {
		limit = 20
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(int64(limit))

	cur, err := s.col.Find(qCtx, bson.M{"target": target}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)

	out := make([]Transaction, 0, limit)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}
