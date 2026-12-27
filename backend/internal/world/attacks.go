package world

import (
	"broarena/internal/combat"
	"math"
	"sort"
	"strconv"
)

type hazard struct {
	point
	attack    combat.Attack
	kind      string
	tick, end int64
}

func (z *Zone) hazard(kind string, pt point, start, life int64, a combat.Attack) {
	z.sequence++
	id := "area:" + strconv.FormatInt(z.sequence, 10)
	z.hazards[id] = &hazard{pt, a, kind, start, start + life}
	z.Objects[id] = Object{ID: id, Category: "area", Kind: kind, X: pt.X, Y: pt.Y, Windup: start}
}
func (z *Zone) launch(a combat.Attack, from, aim point) {
	z.sequence++
	s := a.Fire(z.sequence, from, aim)
	z.shots["shot:"+strconv.FormatInt(s.ID, 10)] = &s
}
func (z *Zone) targets(owner int64, pt point, r float64) []*combat.Target {
	var list []*combat.Target
	if owner > 0 {
		for _, m := range z.mobs {
			if m.HP > 0 && m.Distance(pt) < r {
				list = append(list, &m.Target)
			}
		}
	}
	if owner < 0 || z.Key.Map == "common-hall" || z.Key.Map == "dense-forest" {
		for _, p := range z.Players {
			if owner >= 0 && z.Key.Map != "common-hall" && !p.Sleeping {
				continue
			}
			if p.ID != owner && p.HP > 0 && math.Hypot(p.X-pt.X, p.Y-pt.Y) < r && !z.protected(point{X: p.X, Y: p.Y}) {
				list = append(list, p.target())
			}
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	return list
}
func (z *Zone) hit(a combat.Attack, t *combat.Target, all []*combat.Target, now int64) {
	if a.Owner > 0 && t.ID < 0 {
		for _, m := range z.mobs {
			if m.ID == t.ID {
				m.Owner = a.Owner
				break
			}
		}
	}
	result := a.Hit(t, all, now)
	if p := z.Players[a.Owner]; p != nil && p.HP > 0 && result.Heal > 0 {
		p.HP = min(p.maxHealth(), p.HP+result.Heal)
	}
	if a.ID == "lizard" {
		t.Effects.Add("poison", 2, now)
	}
	if a.ID == "skelet" {
		t.Effects.Add("bleed", 2, now)
	}
	for _, v := range all {
		if p := z.Players[v.ID]; p != nil {
			p.syncTarget(v)
		}
	}
}
func (z *Zone) pierce(p *Player, aim point, now int64) {
	origin := point{X: p.X, Y: p.Y}
	angle := origin.Angle(aim)
	u, v := math.Cos(angle), math.Sin(angle)
	for _, t := range z.targets(p.ID, origin, 90) {
		x, y := t.X-p.X, t.Y-p.Y
		if along := x*u + y*v; along >= 0 && along <= 84 && math.Abs(y*u-x*v) <= 9 {
			t.Physical(10, 0, now)
			t.Effects.Broken = now + 13000
			if q := z.Players[t.ID]; q != nil {
				q.syncTarget(t)
			}
		}
	}
	z.reap(now)
}
func (z *Zone) strike(p *Player, a combat.Attack, aim point, now int64) bool {
	a.Owner = p.ID
	origin := point{X: p.X, Y: p.Y}
	switch a.ID {
	case "poisonstaff":
		if origin.Distance(aim) > 96 {
			return false
		}
		z.hazard("poison", aim, now+1400, 6000, a)
	case "mudstaff":
		if origin.Distance(aim) > 80 {
			return false
		}
		z.hazard("mud", aim, now, 5000, a)
	default:
		if a.Speed > 0 {
			z.launch(a, origin, aim)
			return true
		}
		if a.ID == "horncleaver" {
			n := origin.Towards(origin.Angle(aim), 16)
			if z.walk(n.X, n.Y) {
				origin = n
				p.X, p.Y = n.X, n.Y
			}
		}
		all := z.targets(p.ID, origin, 128)
		for _, t := range a.Melee(origin, aim, all) {
			z.hit(a, t, all, now)
		}
		z.harvest(p, a.Weapon, aim, now)
		z.reap(now)
	}
	return true
}
func (z *Zone) fly(now int64) {
	for id, s := range z.shots {
		all := z.targets(s.Attack.Owner, s.Point, 110)
		hits, alive := s.Fly(Step.Seconds(), all)
		if !z.walk(s.X, s.Y) {
			alive = false
		} else {
			for _, h := range hits {
				z.hit(s.Attack, h.Target, all, now)
			}
		}
		if !alive {
			delete(z.Objects, id)
			delete(z.shots, id)
			continue
		}
		z.Objects[id] = Object{ID: id, Category: "shot", Kind: s.Weapon, X: s.X, Y: s.Y, VX: s.Attack.Speed * math.Cos(s.Angle), VY: s.Attack.Speed * math.Sin(s.Angle), Angle: s.Angle}
	}
	for id, h := range z.hazards {
		if now >= h.end {
			delete(z.Objects, id)
			delete(z.hazards, id)
			continue
		}
		if now < h.tick {
			continue
		}
		h.tick += 1000
		if h.attack.Owner != 0 {
			all := z.targets(h.attack.Owner, h.point, 20.001)
			for _, t := range all {
				if h.kind == "mud" {
					t.Effects.SlowFor(.55, now+1000, now)
					t.Physical(1, 0, now)
					if p := z.Players[t.ID]; p != nil {
						p.syncTarget(t)
					}
				} else {
					z.hit(h.attack, t, all, now)
				}
			}
		}
		for _, p := range z.Players {
			if p.HP <= 0 || h.attack.Owner != 0 && p.ID != h.attack.Owner || math.Hypot(p.X-h.X, p.Y-h.Y) > 20 || z.protected(point{X: p.X, Y: p.Y}) {
				continue
			}
			switch h.kind {
			case "poison":
				p.effects.Add("poison", 5, now)
			case "mud":
				p.effects.SlowFor(.55, now+1000, now)
				if h.attack.Owner != 0 {
					p.hurt(1)
				}
			case "trail":
				if p.trailUntil <= now {
					p.hurt(10)
					p.trailUntil = now + 1000
				}
			}
		}
	}
}
