package persistence

import (
	"broarena/internal/combat"
	"broarena/internal/inventory"
	"broarena/internal/world"
	"database/sql"
	"encoding/json"
	"errors"
)

func (s *Store) Zone(key world.Key) ([]byte, error) {
	var b []byte
	e := s.db.QueryRow("SELECT state FROM zone_state WHERE key=?", key.String()).Scan(&b)
	if errors.Is(e, sql.ErrNoRows) {
		return nil, nil
	}
	return b, e
}
func zone(tx *sql.Tx, k world.Key, data []byte) error {
	if len(data) == 0 {
		return nil
	}
	_, e := tx.Exec("INSERT INTO zone_state VALUES(?,?) ON CONFLICT(key) DO UPDATE SET state=excluded.state", k.String(), data)
	return e
}
func (s *Store) SaveZone(k world.Key, data []byte) error {
	return s.transaction(func(tx *sql.Tx) error { return zone(tx, k, data) })
}
func grant(tx *sql.Tx, id int64, kind string, n int) error {
	return award(tx, id, kind, n, inventory.Detail{})
}
func award(tx *sql.Tx, id int64, kind string, n int, detail inventory.Detail) error {
	i := inventory.Item{UID: "new", Kind: kind}
	if _, ok := combat.Lookup(kind); ok {
		i.Kind = "weapon"
		i.Weapon = kind
	}
	all, e := items(tx, id)
	if e != nil {
		return e
	}
	if kind == "wood" || kind == "ore" {
		for _, existing := range all {
			bag, _, _ := existing.Place()
			if existing.Kind != kind || bag != "grid" {
				continue
			}
			add := min(n, 99-existing.Count)
			if add <= 0 {
				continue
			}
			if _, e = tx.Exec("UPDATE items SET quantity=quantity+? WHERE character=? AND slot=?", add, id, existing.Slot); e != nil {
				return e
			}
			n -= add
			if n == 0 {
				return nil
			}
		}
	}
	all = append(all, i)
	for y := range 5 {
		for x := range 12 {
			slot, err := inventory.Destination(all, inventory.Move{UID: "new", To: "grid", Col: x, Row: y}, false)
			if err == nil {
				b, _ := json.Marshal(detail)
				_, e = tx.Exec("INSERT INTO items(character,slot,kind,weapon,quantity,detail) VALUES(?,?,?,?,?,?)", id, slot, i.Kind, i.Weapon, max(1, n), string(b))
				return e
			}
		}
	}
	return inventory.Conflict
}
func (s *Store) Pickup(id int64, k world.Key, o world.Object, state []byte) error {
	return s.transaction(func(tx *sql.Tx) error {
		if e := award(tx, id, o.Kind, o.Count, inventory.Detail{Trophy: o.Trophy}); e != nil {
			return e
		}
		if _, e := tx.Exec("UPDATE characters SET revision=revision+1 WHERE id=?", id); e != nil {
			return e
		}
		return zone(tx, k, state)
	})
}
func (s *Store) Travel(id int64, k world.Key, pos world.Position, state []byte) error {
	return s.transaction(func(tx *sql.Tx) error {
		if e := zone(tx, k, state); e != nil {
			return e
		}
		graduate := k.Map == "training-arena" && pos.Map == "common-hall"
		if graduate {
			for _, kind := range []string{"sword", "axe", "bow", "ring", "armor"} {
				var count int
				if e := tx.QueryRow("SELECT count(*) FROM items WHERE character=? AND (weapon=? OR kind=?)", id, kind, kind).Scan(&count); e != nil {
					return e
				}
				if count == 0 {
					if e := grant(tx, id, kind, 1); e != nil {
						return e
					}
				}
			}
		}
		r, e := tx.Exec("UPDATE characters SET sleep_until=0,zone=?,x=?,y=?,hp=?,facing=?,tutorial_done=max(tutorial_done,?),revision=revision+1 WHERE id=? AND zone=?", pos.Map, pos.X, pos.Y, pos.HP, pos.Facing, graduate, id, k.Map)
		if e != nil {
			return e
		}
		if n, _ := r.RowsAffected(); n != 1 {
			return world.ErrDenied
		}
		return nil
	})
}
