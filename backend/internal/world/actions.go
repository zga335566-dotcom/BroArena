package world

import (
	"broarena/internal/combat"
	"fmt"
	"math"
	"time"
)

// Action identifies a server-owned object. Requests carry no position, stats or loot.
type Action struct {
	Mobs        map[string]int
	Weapon      string
	Boots, Ring bool
	Map         string `json:"map"`
	Kind        string `json:"kind"`
	ID          string `json:"id"`
	To          string `json:"to"`
}

func (e *Engine) Act(id int64, a Action) (Position, error) {
	gate := &e.updates[id%64]
	gate.Lock()
	defer gate.Unlock()
	e.mu.Lock()
	defer e.mu.Unlock()
	c := e.active[id]
	if c == nil || c.Key.Map != a.Map {
		return Position{}, ErrDenied
	}
	z := e.zones[c.Key]
	z.writer.Lock()
	defer z.writer.Unlock()
	z.mu.Lock()
	defer z.mu.Unlock()
	if err := e.persist(z, false); err != nil {
		return Position{}, err
	}
	p := z.Players[id]
	pos := p.Position
	if p.HP <= 0 && a.Map != "thunderfang" && a.Map != "test-arena" {
		return pos, ErrDenied
	}
	switch a.Kind {
	case "practice", "practice-gear":
		if z.Key.Map != "test-arena" || z.Key.Mode != Solo {
			return pos, ErrDenied
		}
		if _, ok := combat.Lookup(a.Weapon); !ok && a.Weapon != "" {
			return pos, ErrDenied
		}
		if a.Kind == "practice" {
			if math.Hypot(p.X-328, p.Y-72) > 70 {
				return pos, ErrDenied
			}
			for kind, n := range a.Mobs {
				if _, ok := types[kind]; !ok || n < 0 || n > 30 {
					return pos, ErrDenied
				}
			}
			now := time.Now().UnixMilli()
			prev := z.sequence
			z.populate(now)
			z.sequence = prev
			slot := 0
			for kind, n := range a.Mobs {
				for range n {
					x, y := float64(76+slot%25*20), float64(96+slot/25*19)
					if z.walk(x, y) {
						z.addMob(fmt.Sprintf("practice-%d", slot), kind, "", point{X: x, Y: y}, types[kind].hp, now+900)
					}
					slot++
				}
			}
		}
		p.Weapon = a.Weapon
		p.casting = nil
		p.gear.Detail = Gear{}.Detail
		p.gear.Boots = a.Boots
		p.gear.Ring = a.Ring
		return pos, nil
	case "pickup":
		o, ok := z.Objects[a.ID]
		if !ok || o.Category != "pickup" || math.Hypot(p.X-o.X, p.Y-o.Y) > 56 || p.HP == 0 {
			return pos, ErrDenied
		}
		delete(z.Objects, a.ID)
		old := z.armor
		if o.Kind == "armor" {
			z.armor = true
		}
		var b []byte
		var err error
		if z.persistent() {
			b, err = z.checkpoint()
		}
		if err == nil {
			err = e.db.Pickup(id, c.Key, o, b)
		}
		if err != nil {
			z.Objects[a.ID] = o
			z.armor = old
		}
		return pos, err
	case "chest":
		if z.encounter == nil || z.Key.Map != "training-arena" || z.chest || len(z.mobs) > 0 {
			return pos, ErrDenied
		}
		for _, o := range z.Terrain.Objects {
			x, y := float64(o.X*16+8), float64(o.Y*16+8)
			if o.Type == "chest" && math.Hypot(p.X-x, p.Y-y) <= 42 {
				z.chest = true
				z.Objects["armor"] = Object{ID: "armor", Category: "pickup", Kind: "armor", X: x, Y: y + 18}
				return pos, nil
			}
		}
	case "travel":
		return e.transfer(c, z, p, a.To)
	}
	return pos, ErrDenied
}
func (e *Engine) transfer(c *Client, z *Zone, p *Player, to string) (Position, error) {
	from := z.Key.Map
	near := func(key string) bool {
		for _, o := range z.Terrain.Objects {
			reach := 56.
			if key == "door" {
				reach = 42
			}
			if (o.ID == key || key == "door" && o.Type == "door") && math.Hypot(p.X-float64(o.X*16+8), p.Y-float64(o.Y*16+8)) <= reach {
				return true
			}
		}
		return false
	}
	pos := p.Position
	switch from {
	case "first-hall":
		if to != "training-arena" || !near("door") || len(z.mobs) > 0 {
			return pos, ErrDenied
		}
	case "training-arena":
		if to != "common-hall" || !near("door") || !z.armor {
			return pos, ErrDenied
		}
	case "common-hall":
		if to != "dense-forest" || !near("door") {
			return pos, ErrDenied
		}
	case "dense-forest":
		switch to {
		case "village", "crossroads":
			if !near("portal-" + to) {
				return pos, ErrDenied
			}
			x := 78
			if to == "crossroads" {
				x = 320
			}
			p.X, p.Y = float64(x*16+8), 3208
			return p.Position, nil
		case "common-hall":
			if !near("door") {
				return pos, ErrDenied
			}
		case "thunderfang", "wave-arena", "test-arena":
			if !near("portal-arena") {
				return pos, ErrDenied
			}
		default:
			return pos, ErrDenied
		}
	case "thunderfang", "wave-arena", "test-arena":
		if to != "dense-forest" || p.HP > 0 && !near("portal-village") && !(z.raid != nil && z.raid.Ends > 0) {
			return pos, ErrDenied
		}
	default:
		return pos, ErrDenied
	}
	m := e.Maps[to]
	if m == nil {
		return pos, ErrDenied
	}
	_, party, err := e.db.Load(c.ID)
	if err != nil {
		return pos, err
	}
	if _, err = Resolve(to, m.Mode, c.ID, party); err != nil {
		return pos, err
	}
	pos.Map = to
	pos.X, pos.Y, err = m.Spawn()
	if err != nil {
		return pos, err
	}
	if to == "dense-forest" && from != "common-hall" {
		pos.X = 776
		pos.Y = 3208
		pos.HP = max(1, pos.HP)
	}
	var data []byte
	if z.persistent() {
		data, err = z.checkpoint()
		if err != nil {
			return pos, err
		}
	}
	if err = e.db.Travel(c.ID, c.Key, pos, data); err != nil {
		return p.Position, err
	}
	e.drop(c)
	delete(e.pending, c.ID)
	delete(e.recent, c.ID)
	if z.persistent() && len(z.Players) == 0 {
		z.expire = time.Now().UnixMilli() + 5000
	}
	return pos, nil
}
