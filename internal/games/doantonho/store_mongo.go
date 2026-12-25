package doantonho

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type MongoRoundStore struct {
	rounds   *mongo.Collection
	counters *mongo.Collection
}

func NewMongoRoundStore(ctx context.Context, db *mongo.Database) (*MongoRoundStore, error) {
	s := &MongoRoundStore{
		rounds:   db.Collection("doantonho_rounds"),
		counters: db.Collection("counters"),
	}

	idxCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	_, err := s.rounds.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "playerId", Value: 1},
			{Key: "createdAt", Value: -1},
		},
	})
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (s *MongoRoundStore) Save(ctx context.Context, res RoundResult) (RoundResult, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	seq, err := s.nextSeq(qCtx)
	if err != nil {
		return RoundResult{}, err
	}
	res.ID = seq

	if _, err := s.rounds.InsertOne(qCtx, res); err != nil {
		return RoundResult{}, err
	}
	return res, nil
}

func (s *MongoRoundStore) ListByPlayer(ctx context.Context, playerID string, limit int) ([]RoundResult, error) {
	if limit <= 0 {
		limit = defaultHistoryLimit
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetLimit(int64(limit))

	cur, err := s.rounds.Find(qCtx, bson.M{"playerId": playerID}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)

	out := make([]RoundResult, 0, limit)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *MongoRoundStore) nextSeq(ctx context.Context) (int64, error) {
	var doc struct {
		Seq int64 `bson:"seq"`
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	err := s.counters.FindOneAndUpdate(
		ctx,
		bson.M{"_id": "doantonho_round_id"},
		bson.M{"$inc": bson.M{"seq": int64(1)}},
		opts,
	).Decode(&doc)
	return doc.Seq, err
}
