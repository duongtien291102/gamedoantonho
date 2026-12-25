package wallet

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type walletDoc struct {
	ID        string    `bson:"_id"`
	Balance   int64     `bson:"balance"`
	UpdatedAt time.Time `bson:"updatedAt"`
}

type MongoStore struct {
	col            *mongo.Collection
	initialBalance int64
}

func NewMongoStore(db *mongo.Database, initialBalance int64) *MongoStore {
	if initialBalance <= 0 {
		initialBalance = 1000
	}
	return &MongoStore{
		col:            db.Collection("wallets"),
		initialBalance: initialBalance,
	}
}

func (s *MongoStore) Balance(ctx context.Context, playerID string) (int64, error) {
	doc, err := s.ensurePlayer(ctx, playerID)
	if err != nil {
		return 0, err
	}
	return doc.Balance, nil
}

// Debit trừ xu nguyên tử (atomic) bằng điều kiện balance >= amount để chống race-condition / âm xu.
func (s *MongoStore) Debit(ctx context.Context, playerID string, amount int64) (int64, error) {
	if amount <= 0 {
		return 0, ErrInvalidAmount
	}
	if _, err := s.ensurePlayer(ctx, playerID); err != nil {
		return 0, err
	}

	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	filter := bson.M{
		"_id":     playerID,
		"balance": bson.M{"$gte": amount},
	}
	update := bson.M{
		"$inc": bson.M{"balance": -amount},
		"$set": bson.M{"updatedAt": time.Now().UTC()},
	}
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)

	var doc walletDoc
	err := s.col.FindOneAndUpdate(qCtx, filter, update, opts).Decode(&doc)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return 0, ErrInsufficientBalance
		}
		return 0, err
	}
	return doc.Balance, nil
}

func (s *MongoStore) Credit(ctx context.Context, playerID string, amount int64) (int64, error) {
	if amount <= 0 {
		return 0, ErrInvalidAmount
	}
	if _, err := s.ensurePlayer(ctx, playerID); err != nil {
		return 0, err
	}

	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	update := bson.M{
		"$inc": bson.M{"balance": amount},
		"$set": bson.M{"updatedAt": time.Now().UTC()},
	}
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)

	var doc walletDoc
	if err := s.col.FindOneAndUpdate(qCtx, bson.M{"_id": playerID}, update, opts).Decode(&doc); err != nil {
		return 0, err
	}
	return doc.Balance, nil
}

func (s *MongoStore) Reset(ctx context.Context, playerID string) (int64, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	update := bson.M{
		"$set": bson.M{
			"balance":   s.initialBalance,
			"updatedAt": time.Now().UTC(),
		},
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)

	var doc walletDoc
	if err := s.col.FindOneAndUpdate(qCtx, bson.M{"_id": playerID}, update, opts).Decode(&doc); err != nil {
		return 0, err
	}
	return doc.Balance, nil
}

func (s *MongoStore) ensurePlayer(ctx context.Context, playerID string) (walletDoc, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	now := time.Now().UTC()
	update := bson.M{
		"$setOnInsert": bson.M{
			"_id":       playerID,
			"balance":   s.initialBalance,
			"updatedAt": now,
		},
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)

	var doc walletDoc
	err := s.col.FindOneAndUpdate(qCtx, bson.M{"_id": playerID}, update, opts).Decode(&doc)
	return doc, err
}

func (s *MongoStore) TopBalances(ctx context.Context, limit int) ([]BalanceEntry, error) {
	if limit <= 0 {
		limit = 20
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().
		SetSort(bson.D{{Key: "balance", Value: -1}, {Key: "_id", Value: 1}}).
		SetLimit(int64(limit))

	cur, err := s.col.Find(qCtx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)

	out := make([]BalanceEntry, 0, limit)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}
