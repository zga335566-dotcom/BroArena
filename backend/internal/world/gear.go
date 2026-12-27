package world

import (
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"math"
)

type Gear struct {
	inventory.Detail
	Boots, Ring bool
	Bonuses
	Courage int64
}

func (e *Engine) gear(id int64) (Gear, error) {
	if db, ok := e.db.(interface{ Gear(int64) (Gear, error) }); ok {
		return db.Gear(id)
	}
	return Gear{}, nil
}

// A comparable value snapshot: no maps or graph traversal on the tick path.
type Bonuses struct {
	Health, Defense, BonusDamage, Magic int
	Factor, Reach, Cooldown, Fire       float64
	SwordMastery                        bool
}

func BonusesFor(b progression.Build) Bonuses {
	v := b.Stats
	return Bonuses{
		Factor: v["damage_factor"], Health: int(math.Round(v["health"])),
		Defense: int(math.Round(v["defense"])), BonusDamage: int(math.Round(v["damage"])),
		Magic: int(math.Round(v["magic"])), Reach: v["reach"], Cooldown: v["cooldown"],
		Fire: b.Fire, SwordMastery: b.Has("sword_mastery"),
	}
}
func (p *Player) maxHealth() int {
	if p.gear.Health > 0 {
		return p.gear.Health
	}
	return 100
}
