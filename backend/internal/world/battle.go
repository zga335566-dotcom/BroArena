package world

import (
	"broarena/internal/combat"
	"math"
	"sort"
	"time"
)

type cast struct {
	at     int64
	attack combat.Attack
	aim    combat.Point
}
type combatant struct {
	immune, trailUntil int64
	ready              map[string]int64
	pierce, until      int64
	effects            combat.Effects
	casting            *cast
}

// Serialize changes with join, reset and travel. Never hold the simulation
// mutex across persistence. Publish the committed value before replying.
func (e *Engine) changePlayer(id int64, commit func() (func(*Player), error)) error {
	gate := &e.updates[id%64]
	gate.Lock()
	defer gate.Unlock()
	e.mu.Lock()
	sleeping := e.sleepers[id] != nil
	e.mu.Unlock()
	if sleeping {
		return ErrDenied
	}
	apply, err := commit()
	if err != nil {
		return err
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if c := e.active[id]; c != nil {
		z := e.zones[c.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		p := z.Players[id]
		old, weapon := p.gear.Bonuses, p.Weapon
		apply(p)
		if old != p.gear.Bonuses || weapon != p.Weapon {
			p.casting = nil
		}
		p.HP = min(p.HP, p.maxHealth())
	}
	return nil
}

func (e *Engine) EquipmentChange(id int64, commit func() error) error {
	return e.changePlayer(id, func() (func(*Player), error) {
		if err := commit(); err != nil {
			return nil, err
		}
		weapon, err := e.db.Equipped(id)
		if err != nil {
			return nil, err
		}
		gear, err := e.gear(id)
		if err != nil {
			return nil, err
		}
		return func(p *Player) { p.Weapon = weapon; p.gear = gear }, nil
	})
}

func (e *Engine) ProgressionChange(id int64, commit func() (Bonuses, error)) error {
	return e.changePlayer(id, func() (func(*Player), error) {
		bonuses, err := commit()
		if err != nil {
			return nil, err
		}
		return func(p *Player) { p.gear.Bonuses = bonuses }, nil
	})
}
func (p *Player) target() *combat.Target {
	return &combat.Target{ID: p.ID, Point: combat.Point{X: p.X, Y: p.Y}, HP: p.HP, MaxHP: p.maxHealth(), Defense: p.gear.Defense, Effects: p.effects}
}
func (p *Player) syncTarget(t *combat.Target) { p.X, p.Y, p.HP, p.effects = t.X, t.Y, t.HP, t.Effects }
func (z *Zone) command(p *Player, i Input, stamp time.Time) bool {
	if p.Sleeping {
		return false
	}
	if i.Type == "move" {
		if !p.Apply(i, stamp) {
			return false
		}
		p.MoveSeq, p.MoveTick = i.Seq, z.Tick
		return true
	}
	if p.HP <= 0 || i.Seq <= p.Ack || i.Seq > 1<<53-1 || p.casting != nil || i.AimX < 0 || i.AimY < 0 || i.AimX > float64(z.Terrain.Width*16) || i.AimY > float64(z.Terrain.Height*16) {
		return false
	}
	p.Ack = i.Seq
	if i.Type == "haste" && p.gear.Boots && stamp.UnixMilli() >= p.hasteReady {
		p.haste = stamp.UnixMilli() + 5000
		p.hasteReady = stamp.UnixMilli() + 15000
		p.Ack = i.Seq
		return true
	}
	w, ok := combat.Lookup(p.Weapon)
	if !ok {
		return false
	}
	g := p.gear
	if g.Damage > 0 {
		w.Damage = g.Damage
	}
	w.Damage += g.BonusDamage
	if w.ID == "sword" && g.SwordMastery {
		w.Damage++
	}
	if w.ID == "firestaff" {
		w.Damage += g.Magic
	}
	if w.Reach > 0 {
		w.Reach += g.Reach
	}
	if g.Cooldown > 0 {
		w.Cooldown = int(math.Round(float64(w.Cooldown) * g.Cooldown))
	}
	if w.ID == "bow" && g.Ring {
		w.Cooldown /= 2
	}
	if g.Courage > stamp.UnixMilli() {
		w.Damage += 5
	}
	if g.Factor > 0 {
		w.Damage = int(math.Round(float64(w.Damage) * g.Factor))
	}
	a := combat.Attack{FireFraction: g.Fire, Weapon: w, Suffix: g.Suffix, Power: g.Power, Rare: g.Quality == "rare"}
	aim := combat.Point{X: i.AimX, Y: i.AimY}
	now := stamp.UnixMilli()
	t := p.target()
	if i.Type == "pierce" {
		if w.ID != "longsword" || now < p.pierce {
			return false
		}
		if z.raid != nil {
			sleepers := z.raidTargets(true)
			z.raid.Pierce(now, t, aim, a, sleepers...)
			z.syncRaid(sleepers)
		} else {
			z.pierce(p, aim, now)
		}
		p.pierce = now + 7900
		return true
	}
	if i.Type != "attack" || now < p.ready[w.ID] {
		return false
	}
	if w.Cast > 0 {
		p.casting = &cast{now + int64(w.Cast), a, aim}
	} else if z.raid == nil {
		if !z.strike(p, a, aim, now) {
			return false
		}
		return p.cooldown(w, now)
	} else {
		sleepers := z.raidTargets(true)
		if !z.raid.Strike(now, t, a, aim, sleepers...) {
			return false
		}
		z.syncRaid(sleepers)
	}
	p.syncTarget(t)
	return p.cooldown(w, now)
}
func (p *Player) cooldown(w combat.Weapon, now int64) bool {
	if p.ready == nil {
		p.ready = map[string]int64{}
	}
	p.ready[w.ID] = now + int64(w.Cast+w.Cooldown)
	return true
}
func (z *Zone) raidTargets(onlySleeping bool) []*combat.Target {
	var targets []*combat.Target
	for _, p := range z.Players {
		if p.HP > 0 && (!onlySleeping || p.Sleeping) {
			t := p.target()
			t.Sleeping = p.Sleeping
			targets = append(targets, t)
		}
	}
	sort.Slice(targets, func(i, j int) bool { return targets[i].ID < targets[j].ID })
	return targets
}
func (z *Zone) syncRaid(targets []*combat.Target) {
	for _, t := range targets {
		z.Players[t.ID].syncTarget(t)
	}
}
func (z *Zone) raidStep(now int64) {
	live := z.raidTargets(false)
	for _, t := range live {
		p := z.Players[t.ID]
		if c := p.casting; c != nil && now >= c.at {
			z.raid.Strike(now, t, c.attack, c.aim, live...)
			p.casting = nil
		}
	}
	z.raid.Tick(now, Step.Seconds(), live)
	z.syncRaid(live)
}
