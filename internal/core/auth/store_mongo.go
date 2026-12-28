package auth

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/crypto/bcrypt"
)

type MongoStore struct {
	col *mongo.Collection
}

func NewMongoStore(db *mongo.Database) *MongoStore {
	return &MongoStore{
		col: db.Collection("users"),
	}
}

func (s *MongoStore) CreateUser(ctx context.Context, username, password string, role Role) (User, error) {
	return s.CreateUserWithConsent(ctx, username, password, role, "")
}

func (s *MongoStore) CreateUserWithConsent(ctx context.Context, username, password string, role Role, consentVersion string) (User, error) {
	u, err := ValidateCredentials(username, password)
	if err != nil {
		return User{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}

	now := time.Now().UTC()
	user := User{
		Username:     u,
		PasswordHash: string(hash),
		Role:         role,
		CreatedAt:    now,
	}
	if consentVersion != "" {
		user.ConsentAccepted = true
		user.ConsentAt = &now
		user.ConsentVersion = consentVersion
	}

	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if _, err := s.col.InsertOne(qCtx, user); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return User{}, ErrUserExists
		}
		return User{}, err
	}
	return user, nil
}

func (s *MongoStore) UpdatePassword(ctx context.Context, username, newPassword string) error {
	u := NormalizeUsername(username)
	if len(newPassword) < 4 || len(newPassword) > 72 {
		return ErrInvalidPassword
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	res, err := s.col.UpdateOne(qCtx, bson.M{"_id": u}, bson.M{"$set": bson.M{"passwordHash": string(hash)}})
	if err != nil {
		return err
	}
	if res.MatchedCount == 0 {
		return ErrUserNotFound
	}
	return nil
}

func (s *MongoStore) DeleteUser(ctx context.Context, username string) error {
	u := NormalizeUsername(username)
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var user User
	if err := s.col.FindOne(qCtx, bson.M{"_id": u}).Decode(&user); err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return ErrUserNotFound
		}
		return err
	}
	if user.Role == RoleAdmin {
		return ErrCannotDeleteAdmin
	}
	res, err := s.col.DeleteOne(qCtx, bson.M{"_id": u})
	if err != nil {
		return err
	}
	if res.DeletedCount == 0 {
		return ErrUserNotFound
	}
	return nil
}

func (s *MongoStore) Authenticate(ctx context.Context, username, password string) (User, error) {
	user, err := s.FindByUsername(ctx, username)
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return User{}, ErrInvalidCreds
		}
		return User{}, err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
		return User{}, ErrInvalidCreds
	}
	return user, nil
}

func (s *MongoStore) FindByUsername(ctx context.Context, username string) (User, error) {
	u := NormalizeUsername(username)
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var user User
	err := s.col.FindOne(qCtx, bson.M{"_id": u}).Decode(&user)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return User{}, ErrUserNotFound
		}
		return User{}, err
	}
	return user, nil
}

func (s *MongoStore) ListUsers(ctx context.Context) ([]User, error) {
	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	opts := options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}).SetLimit(200)
	cur, err := s.col.Find(qCtx, bson.M{}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(qCtx)

	users := make([]User, 0)
	if err := cur.All(qCtx, &users); err != nil {
		return nil, err
	}
	return users, nil
}

// EnsureAdmin chỉ seed tài khoản admin nếu chưa tồn tại ($setOnInsert), không ghi đè mật khẩu đã đổi.
func (s *MongoStore) EnsureAdmin(ctx context.Context, username, password string) error {
	u, err := ValidateCredentials(username, password)
	if err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}

	qCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	update := bson.M{
		"$setOnInsert": bson.M{
			"_id":          u,
			"passwordHash": string(hash),
			"role":         RoleAdmin,
			"createdAt":    time.Now().UTC(),
		},
	}
	_, err = s.col.UpdateOne(qCtx, bson.M{"_id": u}, update, options.UpdateOne().SetUpsert(true))
	return err
}
