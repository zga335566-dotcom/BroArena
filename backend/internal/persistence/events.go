package persistence

import (
	"broarena/internal/inventory"
	"broarena/internal/world"
	"database/sql"
	"encoding/json"
	"math"
	"math/rand/v2"
	"strconv"
	"strings"
	"time"
)

func (s *Store) Reward(k world.Key, b []byte, amounts map[int64]int) error {
	return s.transaction(func(tx *sql.Tx) error {
		for id, x := range amounts {
			var level, xp, points int
			if e := tx.QueryRow("SELECT level,xp,skill_points FROM characters WHERE id=?", id).Scan(&level, &xp, &points); e != nil {
				return e
			}
			xp += x
			for xp >= 25*level {
				xp -= 25 * level
				level++
				points++
			}
			if _, e := tx.Exec("UPDATE characters SET level=?,xp=?,skill_points=? WHERE id=?", level, xp, points, id); e != nil {
				return e
			}
		}
		return zone(tx, k, b)
	})
}
func (s *Store) Death(id int64, k world.Key, p world.Position) error {
	return s.transaction(func(tx *sql.Tx) error {
		now := time.Now().UnixMilli()
		if _, e := tx.Exec("DELETE FROM graves WHERE expires<=?", now); e != nil {
			return e
		}
		list, e := items(tx, id)
		if e != nil {
			return e
		}
		loot := map[string]inventory.Item{}
		for _, i := range list {
			if strings.HasPrefix(i.Slot, "stash:") {
				continue
			}
			switch i.Kind {
			case "weapon":
				switch i.Weapon {
				case "sword", "bow", "axe", "pickaxe":
					i.Trash = true
				}
			case "armor", "ring":
				i.Trash = true
			case "boots":
			default:
				i.Trash = i.Trash || rand.IntN(5) == 0
			}
			loot[i.Slot] = i
		}
		if len(loot) > 0 {
			b, _ := json.Marshal(loot)
			if _, e = tx.Exec("INSERT INTO graves(instance,nick,x,y,expires,loot) SELECT ?,nick,?,?,?,? FROM accounts WHERE id=?", k.String(), p.X, p.Y, now+120000, string(b), id); e != nil {
				return e
			}
			if _, e = tx.Exec("DELETE FROM items WHERE character=? AND slot NOT LIKE 'stash:%'", id); e != nil {
				return e
			}
		}
		_, e = tx.Exec("UPDATE characters SET sleep_until=0,hp=0,x=?,y=? WHERE id=?", p.X, p.Y, id)
		return e
	})
}
func (s *Store) Reset(id int64, p world.Position) error {
	return s.transaction(func(tx *sql.Tx) error {
		var done bool
		if e := tx.QueryRow("SELECT tutorial_done FROM characters WHERE id=? AND hp<=0", id).Scan(&done); e != nil {
			return e
		}
		if !done {
			p = s.start
		}
		if _, e := tx.Exec(`UPDATE characters SET sleep_until=0,zone=?,x=?,y=?,hp=?,facing=1,skill_points=max(0,level-2),level=max(1,level-1),xp=0,skills='["core"]',active_slot='weapon1',quest='{"smith":"none","slime":"none","husband":"none","metNiece":false}',courage_until=0,revision=revision+1 WHERE id=?`, p.Map, p.X, p.Y, p.HP, id); e != nil {
			return e
		}
		for _, name := range []string{"first-hall", "training-arena"} {
			if _, e := tx.Exec("DELETE FROM zone_state WHERE key=?", world.Key{Map: name, Mode: world.Solo, Owner: id}.String()); e != nil {
				return e
			}
		}
		if _, e := tx.Exec("INSERT INTO items(character,slot,kind,weapon) VALUES(?,'weapon1','weapon','sword')", id); e != nil {
			return e
		}
		if done {
			for _, kind := range []string{"axe", "bow", "ring", "armor"} {
				var n int
				if e := tx.QueryRow("SELECT count(*) FROM items WHERE character=? AND (kind=? OR weapon=?)", id, kind, kind).Scan(&n); e != nil {
					return e
				}
				if n == 0 {
					if e := grant(tx, id, kind, 1); e != nil {
						return e
					}
				}
			}
		}
		return nil
	})
}
func (s *Store) Graves(k world.Key, p world.Position) ([]any, error) {
	rows, e := s.db.Query("SELECT id,nick,x,y,expires,loot FROM graves WHERE instance=? AND expires>? AND abs(x-?)<=768 AND abs(y-?)<=768", k.String(), time.Now().UnixMilli(), p.X, p.Y)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	result := []any{}
	for rows.Next() {
		var id, until int64
		var nick, raw string
		var x, y float64
		if e = rows.Scan(&id, &nick, &x, &y, &until, &raw); e != nil {
			return nil, e
		}
		var loot map[string]inventory.Item
		if math.Hypot(p.X-x, p.Y-y) <= 64 {
			if e = json.Unmarshal([]byte(raw), &loot); e != nil {
				return nil, e
			}
		}
		grid := []any{}
		rings := make([]any, 10)
		bag := map[string]any{"rings": rings}
		for slot, i := range loot {
			i.Slot = slot
			name, a, b := i.Place()
			if name == "grid" {
				grid = append(grid, map[string]any{"col": a, "row": b, "item": i})
			} else if strings.HasPrefix(name, "ring") {
				rings[name[4]-'0'] = i
			} else {
				bag[name] = i
			}
		}
		bag["grid"] = grid
		result = append(result, map[string]any{"id": strconv.FormatInt(id, 10), "map": k.Map, "x": x, "y": y, "nick": nick, "expiresAt": until, "inventory": bag})
	}
	return result, rows.Err()
}
func (s *Store) Take(id int64, k world.Key, p world.Position, grave, uid string) (inventory.Item, error) {
	var taken inventory.Item
	e := s.transaction(func(tx *sql.Tx) error {
		var raw string
		var x, y float64
		if err := tx.QueryRow("SELECT x,y,loot FROM graves WHERE id=? AND instance=? AND expires>?", grave, k.String(), time.Now().UnixMilli()).Scan(&x, &y, &raw); err != nil {
			return err
		}
		var loot map[string]inventory.Item
		if p.HP <= 0 || math.Hypot(p.X-x, p.Y-y) > 56 || json.Unmarshal([]byte(raw), &loot) != nil {
			return inventory.Conflict
		}
		for slot, i := range loot {
			if i.UID == uid && !i.Trash {
				kind := i.Kind
				if kind == "weapon" {
					kind = i.Weapon
				}
				if e := award(tx, id, kind, i.Count, i.Detail); e != nil {
					return e
				}
				taken = i
				delete(loot, slot)
				b, _ := json.Marshal(loot)
				if _, e := tx.Exec("UPDATE graves SET loot=? WHERE id=?", string(b), grave); e != nil {
					return e
				}
				_, e := tx.Exec("UPDATE characters SET revision=revision+1 WHERE id=?", id)
				return e
			}
		}
		return inventory.Conflict
	})
	return taken, e
}
