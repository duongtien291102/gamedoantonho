package stats

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Entry struct {
	Username  string    `json:"username" bson:"username"`
	GameID    string    `json:"gameId" bson:"gameId"`
	Wins      int64     `json:"wins" bson:"wins"`
	Losses    int64     `json:"losses" bson:"losses"`
	Draws     int64     `json:"draws" bson:"draws"`
	BestScore int64     `json:"bestScore" bson:"bestScore"`
	UpdatedAt time.Time `json:"updatedAt" bson:"updatedAt"`
}

type Store interface {
	Record(ctx context.Context, username, gameID, result string, score int64) (Entry, error)
	ListByUser(ctx context.Context, username string) ([]Entry, error)
	Leaderboard(ctx context.Context, gameID string, limit int) ([]Entry, error)
}

type MemoryStore struct {
	mu    sync.RWMutex
	items map[string]Entry
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{items: make(map[string]Entry)}
}

func (s *MemoryStore) Record(_ context.Context, username, gameID, result string, score int64) (Entry, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	g := strings.ToLower(strings.TrimSpace(gameID))
	key := u + "|" + g

	s.mu.Lock()
	defer s.mu.Unlock()
	e := s.items[key]
	e.Username = u
	e.GameID = g
	switch result {
	case "win":
		e.Wins++
	case "loss":
		e.Losses++
	case "draw":
		e.Draws++
	}
	if score > e.BestScore {
		e.BestScore = score
	}
	e.UpdatedAt = time.Now().UTC()
	s.items[key] = e
	return e, nil
}

func (s *MemoryStore) ListByUser(_ context.Context, username string) ([]Entry, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Entry, 0)
	for _, e := range s.items {
		if e.Username == u {
			out = append(out, e)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Wins > out[j].Wins
	})
	return out, nil
}

func (s *MemoryStore) Leaderboard(_ context.Context, gameID string, limit int) ([]Entry, error) {
	g := strings.ToLower(strings.TrimSpace(gameID))
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Entry, 0)
	for _, e := range s.items {
		if g == "" || e.GameID == g {
			out = append(out, e)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Wins != out[j].Wins {
			return out[i].Wins > out[j].Wins
		}
		return out[i].BestScore > out[j].BestScore
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

type MongoStore struct {
	coll *mongo.Collection
}

func NewMongoStore(ctx context.Context, db *mongo.Database) (*MongoStore, error) {
	coll := db.Collection("game_stats")
	_, err := coll.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "username", Value: 1}, {Key: "gameId", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{Keys: bson.D{{Key: "gameId", Value: 1}, {Key: "wins", Value: -1}, {Key: "bestScore", Value: -1}}},
	})
	if err != nil {
		return nil, err
	}
	return &MongoStore{coll: coll}, nil
}

func (s *MongoStore) Record(ctx context.Context, username, gameID, result string, score int64) (Entry, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	g := strings.ToLower(strings.TrimSpace(gameID))
	inc := bson.M{}
	switch result {
	case "win":
		inc["wins"] = 1
	case "loss":
		inc["losses"] = 1
	case "draw":
		inc["draws"] = 1
	}

	update := bson.M{
		"$setOnInsert": bson.M{"username": u, "gameId": g},
		"$set":         bson.M{"updatedAt": time.Now().UTC()},
		"$max":         bson.M{"bestScore": score},
	}
	if len(inc) > 0 {
		update["$inc"] = inc
	}

	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var out Entry
	err := s.coll.FindOneAndUpdate(
		qCtx,
		bson.M{"username": u, "gameId": g},
		update,
		options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
	).Decode(&out)
	return out, err
}

func (s *MongoStore) ListByUser(ctx context.Context, username string) ([]Entry, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	cur, err := s.coll.Find(qCtx, bson.M{"username": u}, options.Find().SetSort(bson.D{{Key: "wins", Value: -1}}))
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)
	out := make([]Entry, 0)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *MongoStore) Leaderboard(ctx context.Context, gameID string, limit int) ([]Entry, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	filter := bson.M{}
	if g := strings.ToLower(strings.TrimSpace(gameID)); g != "" {
		filter["gameId"] = g
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().
		SetSort(bson.D{{Key: "wins", Value: -1}, {Key: "bestScore", Value: -1}}).
		SetLimit(int64(limit))
	cur, err := s.coll.Find(qCtx, filter, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)
	out := make([]Entry, 0)
	if err := cur.All(qCtx, &out); err != nil {
		return nil, err
	}
	return out, nil
}
