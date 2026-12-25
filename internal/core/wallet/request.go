package wallet

import (
	"context"
	"errors"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var (
	ErrRequestNotFound   = errors.New("không tìm thấy yêu cầu cấp xu")
	ErrRequestAlreadyDone = errors.New("yêu cầu này đã được xử lý")
)

type TopupRequest struct {
	ID        int64     `json:"id" bson:"reqId"`
	Username  string    `json:"username" bson:"username"`
	Amount    int64     `json:"amount" bson:"amount"`
	Note      string    `json:"note" bson:"note"`
	Status    string    `json:"status" bson:"status"` // pending | approved | rejected
	CreatedAt time.Time `json:"createdAt" bson:"createdAt"`
}

type RequestStore interface {
	Create(ctx context.Context, req TopupRequest) (TopupRequest, error)
	ListRecent(ctx context.Context, limit int) ([]TopupRequest, error)
	Approve(ctx context.Context, id int64) (TopupRequest, error)
}

type MemoryRequestStore struct {
	mu     sync.Mutex
	nextID int64
	items  []TopupRequest
}

func NewMemoryRequestStore() *MemoryRequestStore {
	return &MemoryRequestStore{}
}

func (s *MemoryRequestStore) Create(_ context.Context, req TopupRequest) (TopupRequest, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.nextID++
	req.ID = s.nextID
	req.Status = "pending"
	if req.CreatedAt.IsZero() {
		req.CreatedAt = time.Now().UTC()
	}
	s.items = append([]TopupRequest{req}, s.items...)
	if len(s.items) > 100 {
		s.items = s.items[:100]
	}
	return req, nil
}

func (s *MemoryRequestStore) ListRecent(_ context.Context, limit int) ([]TopupRequest, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if limit <= 0 || limit > len(s.items) {
		limit = len(s.items)
	}
	out := make([]TopupRequest, limit)
	copy(out, s.items[:limit])
	return out, nil
}

func (s *MemoryRequestStore) Approve(_ context.Context, id int64) (TopupRequest, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.items {
		if s.items[i].ID == id {
			if s.items[i].Status != "pending" {
				return TopupRequest{}, ErrRequestAlreadyDone
			}
			s.items[i].Status = "approved"
			return s.items[i], nil
		}
	}
	return TopupRequest{}, ErrRequestNotFound
}

type MongoRequestStore struct {
	col      *mongo.Collection
	counters *mongo.Collection
}

func NewMongoRequestStore(ctx context.Context, db *mongo.Database) (*MongoRequestStore, error) {
	s := &MongoRequestStore{
		col:      db.Collection("topup_requests"),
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

func (s *MongoRequestStore) Create(ctx context.Context, req TopupRequest) (TopupRequest, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var doc struct {
		Seq int64 `bson:"seq"`
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	if err := s.counters.FindOneAndUpdate(
		qCtx,
		bson.M{"_id": "topup_req_id"},
		bson.M{"$inc": bson.M{"seq": int64(1)}},
		opts,
	).Decode(&doc); err != nil {
		return TopupRequest{}, err
	}

	req.ID = doc.Seq
	req.Status = "pending"
	if req.CreatedAt.IsZero() {
		req.CreatedAt = time.Now().UTC()
	}
	if _, err := s.col.InsertOne(qCtx, req); err != nil {
		return TopupRequest{}, err
	}
	return req, nil
}

func (s *MongoRequestStore) ListRecent(ctx context.Context, limit int) ([]TopupRequest, error) {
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

	out := make([]TopupRequest, 0, limit)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *MongoRequestStore) Approve(ctx context.Context, id int64) (TopupRequest, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var doc TopupRequest
	err := s.col.FindOneAndUpdate(
		qCtx,
		bson.M{"reqId": id, "status": "pending"},
		bson.M{"$set": bson.M{"status": "approved"}},
		opts,
	).Decode(&doc)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return TopupRequest{}, ErrRequestAlreadyDone
		}
		return TopupRequest{}, err
	}
	return doc, nil
}
