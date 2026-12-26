// Package auth validates identities and handles session secrets outside storage.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"golang.org/x/crypto/argon2"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var ErrInvalid = errors.New("invalid credentials")
var ErrBusy = errors.New("authentication busy")
var ErrConflict = errors.New("already taken")
var login = regexp.MustCompile("^[a-z0-9_]{3,24}$")
var nick = regexp.MustCompile("^[a-zA-Zа-яА-ЯёЁ0-9_]{3,16}$")

type User struct {
	ID    int64  `json:"-"`
	Login string `json:"login"`
	Nick  string `json:"nick"`
}
type Credentials struct {
	Login    string `json:"login"`
	Password string `json:"password"`
}
type Store interface {
	Register(string, []byte, []byte, []byte, int64) (User, error)
	Password(string) (User, []byte, []byte, error)
	Issue(int64, []byte, int64) error
	Session([]byte, int64) (User, error)
	Logout([]byte) error
	Nickname(int64, string) error
}
type Service struct {
	Store Store
	slots chan struct{}
}

func New(store Store) *Service { return &Service{store, make(chan struct{}, 2)} }
func Secret() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}
func Digest(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }
func (s *Service) Authenticate(c Credentials, create bool) (User, string, error) {
	var u User
	c.Login = strings.ToLower(strings.TrimSpace(c.Login))
	n := utf8.RuneCountInString(c.Password)
	if !login.MatchString(c.Login) || n < 4 || n > 72 {
		return u, "", ErrInvalid
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		return u, "", ErrBusy
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	var hash []byte
	var err error
	if !create {
		var stored []byte
		u, stored, hash, err = s.Store.Password(c.Login)
		if err == nil {
			salt = stored
		}
	}
	key := argon2.IDKey([]byte(c.Password), salt, 3, 64*1024, 1, 32)
	token := Secret()
	expires := time.Now().Add(24 * time.Hour).Unix()
	if create {
		u, err = s.Store.Register(c.Login, salt, key, Digest(token), expires)
	} else {
		if err != nil || subtle.ConstantTimeCompare(key, hash) != 1 {
			return User{}, "", ErrInvalid
		}
		err = s.Store.Issue(u.ID, Digest(token), expires)
	}
	if err != nil {
		return User{}, "", err
	}
	return u, token, nil
}
func (s *Service) Current(token string) (User, error) {
	if len(token) != 43 {
		return User{}, ErrInvalid
	}
	return s.Store.Session(Digest(token), time.Now().Unix())
}
func (s *Service) Name(u User, name string) (User, error) {
	name = strings.TrimSpace(name)
	if !nick.MatchString(name) || strings.EqualFold(name, u.Login) {
		return u, ErrInvalid
	}
	err := s.Store.Nickname(u.ID, name)
	u.Nick = name
	return u, err
}
