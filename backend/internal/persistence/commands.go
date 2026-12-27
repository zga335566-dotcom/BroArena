package persistence

import (
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"broarena/internal/world"
	"database/sql"
	_ "embed"
	"encoding/json"
	"math"
	"math/rand/v2"
	"strings"
	"time"
)

func layout(tx *sql.Tx, id int64, c inventory.Command, near bool) error {
	list, e := items(tx, id)
	if e != nil {
		return e
	}
	if len(list) != len(c.Moves) || c.Value != "weapon1" && c.Value != "weapon2" {
		return inventory.Conflict
	}
	byID := map[string]inventory.Item{}
	for _, i := range list {
		byID[i.UID] = i
	}
	placed := make([]inventory.Item, 0, len(list))
	for _, m := range c.Moves {
		i, ok := byID[m.UID]
		if !ok {
			return inventory.Conflict
		}
		delete(byID, m.UID)
		dest, e := inventory.Destination(append(placed, i), m, true)
		if e != nil || !near && dest != i.Slot && (m.To == "stash" || strings.HasPrefix(i.Slot, "stash:")) {
			return inventory.Conflict
		}
		i.Slot = dest
		placed = append(placed, i)
	}
	if _, e = tx.Exec("UPDATE items SET slot='moving:'||id WHERE character=?", id); e != nil {
		return e
	}
	for _, i := range placed {
		if _, e = tx.Exec("UPDATE items SET slot=? WHERE character=? AND 'item-'||id=?", i.Slot, id, i.UID); e != nil {
			return e
		}
	}
	_, e = tx.Exec("UPDATE characters SET active_slot=? WHERE id=?", c.Value, id)
	return e
}

//go:embed recipes.json
var book []byte

type recipe struct {
	Craft struct {
		Wood, Ore, Ear, Clump, TrophyCount int
		Trophy                             string
	}
	DamageMin, DamageMax int
	Suffixes             []string
}

var recipes = map[string]recipe{}

func init() {
	if json.Unmarshal(book, &recipes) != nil {
		panic("recipes")
	}
	for name, r := range map[string][]int{"longsword": {15, 2, 0, 0, 3, 8}, "firestaff": {20, 0, 3, 0, 2, 6}, "poisonstaff": {15, 0, 0, 5, 5, 5}} {
		spec := recipe{DamageMin: r[4], DamageMax: r[5], Suffixes: []string{"burn", "poison", "bleed", "shock"}}
		spec.Craft.Wood, spec.Craft.Ore, spec.Craft.Ear, spec.Craft.Clump = r[0], r[1], r[2], r[3]
		if name == "firestaff" {
			spec.Suffixes = []string{"burn", "shock"}
		} else if name == "poisonstaff" {
			spec.Suffixes = []string{"poison", "shock"}
		}
		recipes[name] = spec
	}
}
func roll(name, nick string, r recipe) inventory.Detail {
	rare := rand.IntN(2) == 0
	low, high := r.DamageMin, r.DamageMax
	quality := "common"
	a, b := 1, 3
	if rare {
		quality = "rare"
		a, b = 2, 6
		low, high = (3*low+1)/2, (3*high+1)/2
	}
	switch name {
	case "firestaff":
		low, high = 2, 6
		a, b = 2, 5
		if rare {
			a, b = 4, 10
		}
	case "poisonstaff":
		low, high = 5, 5
		a, b = 1, 2
		if rare {
			a, b = 2, 4
		}
	case "longsword":
		if rare {
			low, high = 6, 16
		}
	}
	return inventory.Detail{Quality: quality, Crafted: true, Crafter: nick, Damage: low + rand.IntN(high-low+1), Suffix: r.Suffixes[rand.IntN(len(r.Suffixes))], Power: a + rand.IntN(b-a+1)}
}
func spend(tx *sql.Tx, id int64, kind string, n int, trophy string, check bool) error {
	if n == 0 {
		return nil
	}
	list, e := items(tx, id)
	if e != nil {
		return e
	}
	for _, i := range list {
		if !strings.HasPrefix(i.Slot, "grid:") || i.Kind != kind || i.Trophy != trophy || i.Trash {
			continue
		}
		used := min(i.Count, n)
		n -= used
		if !check {
			if used == i.Count {
				_, e = tx.Exec("DELETE FROM items WHERE character=? AND slot=?", id, i.Slot)
			} else {
				_, e = tx.Exec("UPDATE items SET quantity=quantity-? WHERE character=? AND slot=?", used, id, i.Slot)
			}
			if e != nil {
				return e
			}
		}
		if n == 0 {
			return nil
		}
	}
	return inventory.Conflict
}
func (s *Store) Command(id int64, c inventory.Command, p world.Position, stash bool) error {
	if p.HP <= 0 {
		return inventory.Conflict
	}
	if c.Kind == "skill" {
		if len(c.Moves) > 0 {
			return inventory.Conflict
		}
		_, err := s.ChangeProgression(id, c.Revision, progression.Game.Version(), "learn", c.Value)
		return err
	}
	return s.transaction(func(tx *sql.Tx) error {
		e := claimRevision(tx, id, c.Revision)
		if e != nil {
			return e
		}
		near := func(x, y int) bool {
			return p.Map == "dense-forest" && math.Hypot(p.X-float64(x*16+8), p.Y-float64(y*16+8)) <= 64
		}
		if c.Kind == "layout" {
			return layout(tx, id, c, stash)
		}
		var raw, nick string
		if e = tx.QueryRow("SELECT quest,nick FROM characters JOIN accounts USING(id) WHERE id=?", id).Scan(&raw, &nick); e != nil {
			return e
		}
		q := map[string]any{}
		if e = json.Unmarshal([]byte(raw), &q); e != nil {
			return e
		}
		need := func(k string, n int) error { return spend(tx, id, k, n, "", false) }
		switch c.Kind {
		case "drink":
			if e = need("potion", 1); e != nil {
				return e
			}
			_, e = tx.Exec("UPDATE characters SET courage_until=? WHERE id=?", time.Now().Add(4*time.Minute).UnixMilli(), id)
			return e
		case "brew":
			if q["husband"] != "ready" || !(near(15, 163) || near(19, 164)) || need("ear", 3) != nil {
				return inventory.Conflict
			}
			return grant(tx, id, "potion", 1)
		case "craft":
			if c.Value == "forge_sword" {
				st, err := readProgress(tx, id)
				if err != nil {
					return err
				}
				b, err := progression.Game.Restore(st)
				if err != nil {
					return err
				}
				if !b.Has("forge_sword") || !near(20, 166) || need("wood", 10) != nil || need("ore", 2) != nil {
					return inventory.Conflict
				}
				return grant(tx, id, "sword", 1)
			}
			spec, ok := recipes[c.Value]
			if !ok || !near(20, 166) {
				return inventory.Conflict
			}
			m := spec.Craft
			if need("wood", m.Wood) != nil || need("ore", m.Ore) != nil || need("ear", m.Ear) != nil || need("clump", m.Clump) != nil || spend(tx, id, "trophy", m.TrophyCount, m.Trophy, false) != nil {
				return inventory.Conflict
			}
			return award(tx, id, c.Value, 1, roll(c.Value, nick, spec))
		case "quest":
			switch {
			case (c.Value == "met" || c.Value == "slime") && p.Map == "common-hall" && math.Hypot(p.X-216, p.Y-216) <= 64 && q["slime"] == "none":
				q["metNiece"] = true
				if c.Value == "slime" {
					q["slime"] = "accepted"
				}
			case c.Value == "boots" && q["slime"] == "accepted" && near(17, 164) && need("clump", 5) == nil:
				q["slime"] = "done"
				e = grant(tx, id, "boots", 1)
			case c.Value == "husband" && q["slime"] == "done" && q["husband"] == "none" && near(19, 164):
				q["husband"] = "accepted"
			case c.Value == "alchemy" && q["husband"] == "accepted" && near(19, 164) && spend(tx, id, "ear", 3, "", true) == nil:
				q["husband"] = "ready"
			case c.Value == "smith" && q["husband"] == "ready" && q["smith"] == "none" && near(29, 164):
				q["smith"] = "accepted"
				e = grant(tx, id, "pickaxe", 1)
			case c.Value == "sword" && q["smith"] == "accepted" && near(29, 164) && need("wood", 10) == nil && need("ore", 2) == nil:
				q["smith"] = "done"
				e = grant(tx, id, "longsword", 1)
			default:
				return inventory.Conflict
			}
			if e != nil {
				return e
			}
			b, _ := json.Marshal(q)
			_, e = tx.Exec("UPDATE characters SET quest=? WHERE id=?", string(b), id)
			return e
		}
		return inventory.Conflict
	})
}
