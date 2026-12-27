// Package raid simulates one Thunderfang instance. Times are simulation milliseconds.
package raid

import (
	"broarena/internal/combat"
	"math"
)

type Point = combat.Point
type Target = combat.Target

var center = Point{X: 224, Y: 144}
var names = [6]string{"Топот", "Камнепад", "Разлом", "Кольцо огня", "Крест ярости", "Вулкан"}

type Area struct {
	Point
	Radius float64 `json:"r"`
	Inner  float64 `json:"inner"`
}
type Goblin struct {
	Swing    int64   `json:"swing,omitempty"`
	AngleRad float64 `json:"angle,omitempty"`
	Target
	ready  int64
	target int64
}
type Pool struct {
	Owner int64 `json:"owner"`
	Point
	Start, Until, Tick int64
	Attack             combat.Attack `json:"-"`
	Mud                bool          `json:"mud"`
}
type State struct {
	Boss   Target        `json:"boss"`
	Phase  int           `json:"phase"`
	Mobs   []Goblin      `json:"mobs"`
	Areas  []Area        `json:"zones"`
	Attack string        `json:"attack"`
	Impact int64         `json:"impact"`
	Ends   int64         `json:"ends"`
	Shots  []combat.Shot `json:"shots"`
	Pools  []Pool        `json:"pools"`
}
type Raid struct {
	State
	step, power          int
	wave, attack, nextID int64
	immune               map[int64]int64
}

func New(now int64) *Raid {
	r := &Raid{immune: map[int64]int64{}, wave: now + 10000, attack: now + 4000}
	r.Phase = 1
	r.Boss = Target{Boss: true, Point: center, HP: 500, MaxHP: 500}
	return r
}
func (r *Raid) Snapshot() State {
	s := r.State
	s.Areas = append([]Area{}, r.Areas...)
	s.Mobs = append([]Goblin{}, r.Mobs...)
	s.Pools = append([]Pool{}, r.Pools...)
	s.Shots = append([]combat.Shot{}, r.Shots...)
	return s
}
func (r *Raid) warn(now int64, players []*Target) {
	kind := (r.Phase-1)*3 + r.step%3
	target := players[r.step/3%len(players)]
	r.Attack = names[kind]
	r.step++
	r.Impact = now + 1550
	r.attack = r.Impact + 2100
	if kind >= 3 {
		r.Impact = now + 1250
		r.attack = r.Impact + 1450
	}
	r.power = [6]int{16, 12, 18, 21, 18, 17}[kind]
	circle := func(p Point, rad float64) { r.Areas = append(r.Areas, Area{p, rad, 0}) }
	line := func(angle float64) {
		for j := -11; j <= 11; j++ {
			circle(center.Towards(angle, float64(j*22)), 17)
		}
	}
	switch kind {
	case 0:
		circle(center, 72)
	case 1:
		for _, p := range players {
			circle(p.Point, 34)
		}
	case 2:
		line(center.Angle(target.Point))
	case 3:
		r.Areas = append(r.Areas, Area{center, 166, 56})
	case 4:
		a := float64(r.step%2) * math.Pi / 4
		line(a)
		line(a + math.Pi/2)
	case 5:
		circle(center, 47)
		for i := range 8 {
			a := float64(i) * math.Pi / 4
			circle(Point{X: 224 + 110*math.Cos(a), Y: 144 + 96*math.Sin(a)}, 32)
		}
		circle(target.Point, 26)
	}
}
func (r *Raid) cancel() { r.Areas = nil; r.Attack = ""; r.Impact = 0 }
func (r *Raid) resolve(now int64) {
	if r.Ends != 0 {
		return
	}
	if r.Boss.HP <= 0 {
		r.cancel()
		if r.Phase == 1 {
			r.Phase = 2
			r.Boss = Target{Boss: true, Point: center, HP: 700, MaxHP: 700}
			r.attack = now + 3000
			r.wave = now + 2000
			r.step = 0
		} else {
			r.Ends = now + 30000
			r.Mobs = nil
			r.Pools = nil
			r.Shots = nil
			return
		}
	}
	live := r.Mobs[:0]
	for _, m := range r.Mobs {
		if m.HP > 0 {
			live = append(live, m)
		}
	}
	r.Mobs = live
}
func (r *Raid) targets() []*Target {
	all := make([]*Target, 0, len(r.Mobs)+1)
	for i := range r.Mobs {
		all = append(all, &r.Mobs[i].Target)
	}
	return append(all, &r.Boss)
}
func (r *Raid) attackTargets(owner int64, players []*Target) []*Target {
	all := r.targets()
	for _, p := range players {
		if p.Sleeping && p.ID != owner && p.HP > 0 {
			all = append(all, p)
		}
	}
	return all
}
func (r *Raid) hit(a combat.Attack, t *Target, all []*Target, now int64, p *Target) {
	result := a.Hit(t, all, now)
	if result.Interrupt && t.Boss {
		r.cancel()
	}
	if p != nil && p.HP > 0 {
		p.HP = min(p.MaxHP, p.HP+result.Heal)
	}
}

// Strike receives a server-equipped weapon after cooldown and cast validation.
func (r *Raid) Strike(now int64, p *Target, a combat.Attack, aim Point, players ...*Target) bool {
	if p.HP <= 0 || r.Ends != 0 {
		return false
	}
	a.Owner = p.ID
	switch a.ID {
	case "mudstaff", "poisonstaff":
		mud := a.ID == "mudstaff"
		reach, start, duration := 96., now+1400, int64(6000)
		if mud {
			reach, start, duration = 80, now, 5000
		}
		if p.Distance(aim) > reach {
			return false
		}
		r.Pools = append(r.Pools, Pool{p.ID, aim, start, start + duration, start, a, mud})
	default:
		if a.Speed > 0 {
			r.nextID++
			r.Shots = append(r.Shots, a.Fire(r.nextID, p.Point, aim))
		} else {
			if a.ID == "horncleaver" {
				next := p.Towards(p.Angle(aim), 16)
				if next.X >= 21 && next.X <= 427 && next.Y >= 16 && next.Y <= 294 {
					p.Point = next
				}
			}
			all := r.attackTargets(p.ID, players)
			for _, t := range a.Melee(p.Point, aim, all) {
				r.hit(a, t, all, now, p)
			}
			r.resolve(now)
		}
	}
	return true
}
func (r *Raid) Pierce(now int64, p *Target, aim Point, a combat.Attack, players ...*Target) {
	if p.HP <= 0 || r.Ends != 0 || a.ID != "longsword" {
		return
	}
	angle := p.Angle(aim)
	u, v := math.Cos(angle), math.Sin(angle)
	for _, t := range r.attackTargets(p.ID, players) {
		x, y := t.X-p.X, t.Y-p.Y
		along, side := x*u+y*v, math.Abs(y*u-x*v)
		radius := 0.
		if t.Boss {
			radius = 28
		}
		if math.Hypot(max(-along, along-84, 0), max(side-9, 0)) <= radius+1e-8 {
			t.Physical(10, 0, now)
			t.Effects.Broken = now + 13000
			t.Effects.Add(a.Suffix, a.Power, now)
		}
	}
	r.resolve(now)
}
func (r *Raid) summon(now int64) {
	if len(r.Mobs) > 8 {
		return
	}
	for i := range 8 {
		angle := float64(i) * math.Pi / 4
		r.nextID++
		r.Mobs = append(r.Mobs, Goblin{Target: Target{ID: r.nextID, HP: 10, MaxHP: 10, Point: Point{X: 224 + 192*math.Cos(angle), Y: 160 + 128*math.Sin(angle)}}, ready: now + 1000})
	}
}
func clamp(p Point) Point { p.X = min(424, max(24, p.X)); p.Y = min(296, max(24, p.Y)); return p }
func (r *Raid) separate() {
	for range 20 {
		moved := false
		for i := range r.Mobs {
			m := &r.Mobs[i]
			for j := range i {
				other := &r.Mobs[j]
				d := other.Distance(m.Point)
				if d >= 15.95 {
					continue
				}
				moved = true
				angle := other.Angle(m.Point)
				if d == 0 {
					angle = float64(m.ID) * 2.4
				}
				m.Point = m.Towards(angle, (16-d)/2)
				other.Point = other.Towards(angle, (d-16)/2)
			}
		}
		for i := range r.Mobs {
			r.Mobs[i].Point = clamp(r.Mobs[i].Point)
		}
		if !moved {
			return
		}
	}
}
func (r *Raid) chase(now int64, dt float64, players []*Target) {
	for i := range r.Mobs {
		m := &r.Mobs[i]
		var p *Target
		d := math.Inf(1)
		for _, v := range players {
			if dist := m.Distance(v.Point); v.HP > 0 && dist < d {
				p = v
				d = dist
			}
		}
		if p == nil {
			break
		}
		if d > 16 || m.target != p.ID {
			m.Windup = 0
		}
		if now < m.Effects.Root {
			continue
		}
		speed := 42.
		if now < m.Effects.Slow {
			speed *= m.Effects.Factor
		}
		fear := now < m.Effects.Fear
		if d > 12 || fear {
			step := min(d-10, speed*dt)
			if fear {
				step = -speed * dt
			}
			m.Point = m.Towards(m.Angle(p.Point), step)
		}
		if d <= 16 && !fear && now >= m.ready {
			m.target = p.ID
			if m.Windup == 0 {
				m.Windup = now + 400
			}
			if now >= m.Windup && now >= r.immune[p.ID] {
				m.Swing, m.AngleRad = now, m.Angle(p.Point)
				p.HP = max(0, p.HP-max(1, 10+p.Effects.Bleed-p.Defense))
				r.immune[p.ID] = now + 1200
				m.Windup = 0
			}
		}
	}
	r.separate()
}
func (r *Raid) Tick(now int64, dt float64, players []*Target) {
	if len(players) == 0 || r.Ends != 0 {
		return
	}
	owner := func(id int64) *Target {
		for _, p := range players {
			if p.ID == id {
				return p
			}
		}
		return nil
	}
	for id, until := range r.immune {
		if until <= now {
			delete(r.immune, id)
		}
	}
	for _, p := range players {
		p.HP = max(0, p.HP-p.Effects.Tick(now))
	}
	for _, t := range r.targets() {
		t.HP = max(0, t.HP-t.Effects.Tick(now))
	}
	r.resolve(now)
	if r.Ends != 0 {
		return
	}
	shots := r.Shots[:0]
	for i := range r.Shots {
		s := &r.Shots[i]
		all := r.attackTargets(s.Attack.Owner, players)
		hits, alive := s.Fly(dt, all)
		for _, h := range hits {
			r.hit(s.Attack, h.Target, all, now, owner(s.Attack.Owner))
		}
		r.resolve(now)
		if r.Ends != 0 {
			return
		}
		if alive && s.X >= 16 && s.X <= 432 && s.Y >= 16 && s.Y <= 304 {
			shots = append(shots, *s)
		}
	}
	r.Shots = shots
	pools := r.Pools[:0]
	for _, pool := range r.Pools {
		if now >= pool.Until {
			continue
		}
		due := now >= pool.Tick
		if due {
			pool.Tick += 1000
		}
		caster := owner(pool.Attack.Owner)
		if due && caster != nil && caster.HP > 0 && pool.Distance(caster.Point) <= 20 {
			if pool.Mud {
				caster.HP = max(0, caster.HP-1-caster.Effects.Bleed)
			} else {
				caster.Effects.Add("poison", 5, now)
				caster.Effects.Add(pool.Attack.Suffix, pool.Attack.Power, now)
			}
		}
		all := r.attackTargets(pool.Owner, players)
		for _, t := range all {
			radius := 20.
			if t.Boss {
				radius = 48
			}
			if pool.Distance(t.Point) > radius {
				continue
			}
			if pool.Mud {
				t.Effects.SlowFor(.55, now+250, now)
				if due {
					t.Physical(1, 0, now)
				}
			} else if due {
				r.hit(pool.Attack, t, all, now, caster)
			}
		}
		r.resolve(now)
		if r.Ends != 0 {
			return
		}
		pools = append(pools, pool)
	}
	r.Pools = pools
	if r.Impact != 0 && now >= r.Impact {
		for _, p := range players {
			for _, a := range r.Areas {
				if d := a.Distance(p.Point); d >= a.Inner && d <= a.Radius {
					p.HP = max(0, p.HP-max(1, r.power+p.Effects.Bleed-p.Defense))
					break
				}
			}
		}
		r.cancel()
	}
	if now >= r.attack {
		r.warn(now, players)
	}
	if now >= r.wave {
		r.summon(now)
		r.wave = now + 26000
		if r.Phase == 2 {
			r.wave = now + 20000
		}
	}
	r.chase(now, dt, players)
}
