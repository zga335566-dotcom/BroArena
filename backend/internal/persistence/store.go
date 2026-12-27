// Package persistence implements transactional account and world storage.
package persistence

import (
	"broarena/internal/auth"
	"broarena/internal/world"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"modernc.org/sqlite"
	"strings"
	"time"
)

//go:embed migrations/*.sql
var schema embed.FS

type Store struct {
	db    *sql.DB
	start world.Position
}

func Open(path string, start world.Position) (*Store, error) {
	db, e := sql.Open("sqlite", path)
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	s := &Store{db, start}
	if e = s.migrate(); e != nil {
		db.Close()
		return nil, e
	}
	return s, nil
}
func (s *Store) migrate() error {
	if _, e := s.db.Exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)"); e != nil {
		return e
	}
	files, e := schema.ReadDir("migrations")
	if e != nil {
		return e
	}
	for _, f := range files {
		b, e := schema.ReadFile("migrations/" + f.Name())
		if e != nil {
			return e
		}
		e = s.transaction(func(tx *sql.Tx) error {
			r, e := tx.Exec("INSERT OR IGNORE INTO migrations VALUES(?)", f.Name())
			if e != nil {
				return e
			}
			if n, _ := r.RowsAffected(); n == 0 {
				return nil
			}
			_, e = tx.Exec(string(b))
			return e
		})
		if e != nil {
			return fmt.Errorf("migration %s: %w", f.Name(), e)
		}
	}
	return nil
}
func (s *Store) Close() error       { return s.db.Close() }
func (s *Store) Ping() error        { return s.db.Ping() }
func (s *Store) Stats() sql.DBStats { return s.db.Stats() }
func (s *Store) transaction(fn func(*sql.Tx) error) error {
	tx, e := s.db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if e = fn(tx); e != nil {
		return e
	}
	return tx.Commit()
}
func checked(e error) error {
	var se *sqlite.Error
	if errors.As(e, &se) && se.Code() == 2067 {
		return auth.ErrConflict
	}
	if errors.Is(e, sql.ErrNoRows) {
		return auth.ErrInvalid
	}
	return e
}
func (s *Store) Register(login string, salt, hash, key []byte, expires int64) (auth.User, error) {
	u := auth.User{Login: login}
	p := s.start
	e := s.transaction(func(tx *sql.Tx) error {
		r, e := tx.Exec("INSERT INTO accounts(login,salt,argon2id_v1) VALUES(?,?,?)", login, salt, hash)
		if e != nil {
			return checked(e)
		}
		u.ID, e = r.LastInsertId()
		if e != nil {
			return e
		}
		if _, e = tx.Exec("INSERT INTO characters(id,zone,x,y,hp,facing) VALUES(?,?,?,?,?,?)", u.ID, p.Map, p.X, p.Y, p.HP, p.Facing); e != nil {
			return e
		}
		if _, e = tx.Exec("INSERT INTO items(character,slot,kind,weapon) VALUES(?,'weapon1','weapon','sword')", u.ID); e != nil {
			return e
		}
		_, e = tx.Exec("INSERT INTO sessions VALUES(?,?,?)", key, u.ID, expires)
		return e
	})
	return u, e
}
func (s *Store) Password(login string) (auth.User, []byte, []byte, error) {
	var u auth.User
	var salt, key []byte
	e := s.db.QueryRow("SELECT id,login,coalesce(nick,''),salt,argon2id_v1 FROM accounts WHERE login=?", login).Scan(&u.ID, &u.Login, &u.Nick, &salt, &key)
	return u, salt, key, checked(e)
}
func (s *Store) Issue(id int64, key []byte, expires int64) error {
	return s.transaction(func(tx *sql.Tx) error {
		if _, e := tx.Exec("DELETE FROM sessions WHERE expires<=?", time.Now().Unix()); e != nil {
			return e
		}
		_, e := tx.Exec("INSERT INTO sessions VALUES(?,?,?)", key, id, expires)
		return e
	})
}
func (s *Store) Session(key []byte, now int64) (auth.User, error) {
	var u auth.User
	e := s.db.QueryRow("SELECT id,login,coalesce(nick,'') FROM accounts JOIN sessions ON account=id WHERE digest=? AND expires>?", key, now).Scan(&u.ID, &u.Login, &u.Nick)
	return u, checked(e)
}
func (s *Store) Logout(key []byte) error {
	_, e := s.db.Exec("DELETE FROM sessions WHERE digest=?", key)
	return e
}
func (s *Store) Nickname(id int64, name string) error {
	r, e := s.db.Exec("UPDATE accounts SET nick=?,nick_key=? WHERE id=? AND nick IS NULL", name, strings.ToLower(name), id)
	if e != nil {
		return checked(e)
	}
	if n, _ := r.RowsAffected(); n != 1 {
		return auth.ErrConflict
	}
	return nil
}
func (s *Store) Load(id int64) (world.Position, int64, error) {
	var p world.Position
	var party int64
	e := s.db.QueryRow("SELECT zone,x,y,hp,facing,sleep_until,coalesce(party,0) FROM characters LEFT JOIN members ON character=id WHERE id=?", id).Scan(&p.Map, &p.X, &p.Y, &p.HP, &p.Facing, &p.SleepUntil, &party)
	return p, party, e
}
func (s *Store) Save(players map[int64]world.Position) error {
	return s.transaction(func(tx *sql.Tx) error {
		for id, p := range players {
			if _, e := tx.Exec("UPDATE characters SET x=?,y=?,hp=?,facing=?,sleep_until=? WHERE id=? AND zone=? AND hp>0", p.X, p.Y, p.HP, p.Facing, p.SleepUntil, id, p.Map); e != nil {
				return e
			}
		}
		return nil
	})
}

func (s *Store) Sleepers(now int64) (map[int64]string, error) {
	rows, err := s.db.Query("SELECT c.id,a.nick FROM characters c JOIN accounts a ON c.id=a.id WHERE sleep_until>? AND hp>0 AND a.nick IS NOT NULL", now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		var id int64
		var nick string
		if err = rows.Scan(&id, &nick); err != nil {
			return nil, err
		}
		out[id] = nick
	}
	return out, rows.Err()
}
