package world

import (
	"broarena/internal/combat"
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

func (e *Engine) EquipmentChange(id int64, commit func() error) error {
	gate := &e.updates[id%64]
	gate.Lock()
	defer gate.Unlock()
	if err := commit(); err != nil {
		return err
	}
	weapon, err := e.db.Equipped(id)
	if err != nil {
		return err
	}
	gear, err := e.gear(id)
	if err != nil {
		return err
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if c := e.active[id]; c != nil {
		z := e.zones[c.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		p := e.zones[c.Key].Players[id]
		if p.Weapon != weapon {
			p.casting = nil
		}
		p.Weapon = weapon
		p.gear = gear
	}
	return err
}
func (p *Player) target() *combat.Target {
	return &combat.Target{ID: p.ID, Point: combat.Point{X: p.X, Y: p.Y}, HP: p.HP, MaxHP: p.maxHealth(), Defense: min(p.gear.Down, 2), Effects: p.effects}
}
func (p *Player) syncTarget(t *combat.Target) { p.X, p.Y, p.HP, p.effects = t.X, t.Y, t.HP, t.Effects }
func (z *Zone) command(p *Player, i Input, stamp time.Time) bool {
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
	if g.Up >= 1 {
		w.Damage++
	}
	if g.Up >= 2 && w.Reach > 0 {
		w.Reach += 8
	}
	if g.Up >= 3 {
		w.Cooldown = (w.Cooldown*8 + 5) / 10
	}
	if w.ID == "bow" && g.Ring {
		w.Cooldown /= 2
	}
	if g.Courage > stamp.UnixMilli() {
		w.Damage += 5
	}
	a := combat.Attack{Weapon: w, Suffix: g.Suffix, Power: g.Power, Rare: g.Quality == "rare"}
	aim := combat.Point{X: i.AimX, Y: i.AimY}
	now := stamp.UnixMilli()
	t := p.target()
	if i.Type == "pierce" {
		if w.ID != "longsword" || now < p.pierce {
			return false
		}
		if z.raid != nil {
			z.raid.Pierce(now, t, aim, a)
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
	} else if !z.raid.Strike(now, t, a, aim) {
		return false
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
func (z *Zone) raidStep(now int64) {
	live := make([]*combat.Target, 0, len(z.Players))
	for _, p := range z.Players {
		if p.HP > 0 {
			live = append(live, p.target())
		}
	}
	sort.Slice(live, func(i, j int) bool { return live[i].ID < live[j].ID })
	for _, t := range live {
		p := z.Players[t.ID]
		if c := p.casting; c != nil && now >= c.at {
			z.raid.Strike(now, t, c.attack, c.aim)
			p.casting = nil
		}
	}
	z.raid.Tick(now, Step.Seconds(), live)
	for _, t := range live {
		z.Players[t.ID].syncTarget(t)
	}
}
