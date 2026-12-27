// Package combat owns weapon timing, hit geometry and status effects.
package combat

import (
	_ "embed"
	"encoding/json"
	"math"
	"sort"
)

type Weapon struct {
	ID                                     string
	Damage, Cooldown, Resource, Life, Cast int
	Reach, Arc, Speed                      float64
}

//go:embed weapons.json
var catalog []byte
var weapons = map[string]Weapon{}

func init() {
	var list []Weapon
	if json.Unmarshal(catalog, &list) != nil {
		panic("invalid weapons")
	}
	for _, w := range list {
		if w.ID == "" || w.Cooldown <= 0 || weapons[w.ID].ID != "" {
			panic("invalid weapon")
		}
		weapons[w.ID] = w
	}
}
func Lookup(id string) (Weapon, bool) { w, ok := weapons[id]; return w, ok }

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

func (p Point) Distance(q Point) float64 { return math.Hypot(p.X-q.X, p.Y-q.Y) }
func (p Point) Angle(q Point) float64    { return math.Atan2(q.Y-p.Y, q.X-p.X) }
func (p Point) Towards(angle, d float64) Point {
	return Point{p.X + math.Cos(angle)*d, p.Y + math.Sin(angle)*d}
}

type Effects struct {
	Burn                           int `json:"burn,omitempty"`
	Poison                         int `json:"poison,omitempty"`
	Bleed                          int `json:"bleed,omitempty"`
	Shock                          int `json:"shock,omitempty"`
	Mark, Broken, Fear, Root, Slow int64
	Factor                         float64
	BurnAt, Decay                  int64
}

func (e *Effects) Add(name string, n int, now int64) {
	if n <= 0 {
		return
	}
	switch name {
	case "burn":
		if e.Burn == 0 {
			e.BurnAt = now + 500
		}
		e.Burn += n
	case "poison":
		e.Poison += n
	case "bleed":
		e.Bleed += n
	case "shock":
		e.Shock += n
	default:
		return
	}
	if e.Decay == 0 {
		e.Decay = now + 1000
	}
}
func (e *Effects) SlowFor(factor float64, until, now int64) {
	if e.Slow <= now || factor < e.Factor {
		e.Factor = factor
	}
	e.Slow = max(e.Slow, until)
}

// Tick orders half-second burns before simultaneous one-second decay.
func (e *Effects) Tick(now int64) int {
	total := 0
	for e.Decay != 0 {
		at := e.Decay
		if e.Burn > 0 {
			at = min(at, e.BurnAt)
		}
		if at > now {
			break
		}
		damage, bleed := 0, e.Bleed
		if e.Burn > 0 && e.BurnAt == at {
			damage += e.Burn + e.Shock/4
			e.BurnAt += 500
		}
		if at == e.Decay {
			if e.Poison > 0 {
				damage += e.Poison + e.Shock/4
			}
			damage += e.Shock / 2
			e.Burn = max(0, e.Burn-3)
			e.Poison = max(0, e.Poison-1)
			e.Bleed = max(0, e.Bleed-1)
			e.Shock = max(0, e.Shock-1)
			e.Decay += 1000
			if e.Poison+e.Shock+e.Burn+e.Bleed == 0 {
				e.Decay = 0
			}
		}
		if damage > 0 {
			total += damage + bleed
		}
	}
	return total
}

type Target struct {
	Sleeping bool `json:"-"`
	Defense  int  `json:"-"`
	Point
	ID      int64   `json:"id"`
	HP      int     `json:"hp"`
	MaxHP   int     `json:"maxHp"`
	Boss    bool    `json:"boss,omitempty"`
	Effects Effects `json:"effects"`
	Windup  int64   `json:"windup,omitempty"`
}
type Attack struct {
	FireFraction float64
	Weapon
	Suffix string
	Power  int
	Rare   bool
	Owner  int64
}

func (t *Target) Physical(n, ignore int, now int64) {
	if t.Effects.Mark > now {
		n += 2
		t.Effects.Mark = 0
	}
	if t.Effects.Broken > now {
		ignore += 3
	}
	t.HP = max(0, t.HP-max(1, n+t.Effects.Bleed+min(8, ignore)-t.Defense))
}

type Result struct {
	Heal      int
	Interrupt bool
}

// Hit applies on-hit effects. The owning zone handles deaths and rewards.
func (a Attack) Hit(t *Target, all []*Target, now int64) Result {
	r := Result{}
	if t.HP <= 0 {
		return r
	}
	n := a.Damage
	switch a.ID {
	case "firestaff":
		t.Effects.Add("burn", n, now)
	case "poisonstaff":
		t.Effects.Add("poison", 5, now)
	default:
		if a.ID == "bonedagger" && 10*t.HP < 3*t.MaxHP {
			n *= 2
		}
		ignore := 0
		if a.ID == "ogrefang" {
			ignore = 2
		}
		if a.FireFraction > 0 {
			fire := min(n, int(math.Round(float64(n)*a.FireFraction)))
			t.Effects.Add("burn", fire, now)
			n -= fire
		}
		if n > 0 {
			t.Physical(n, ignore, now)
		}
		if a.ID == "wogolstaff" {
			var next *Target
			best := 72.
			for _, other := range all {
				if d := t.Distance(other.Point); other != t && other.HP > 0 && d < best {
					next = other
					best = d
				}
			}
			if next != nil {
				next.Physical((n+1)/2, 0, now)
				shock := 2
				if a.Rare {
					shock++
				}
				if next.HP > 0 {
					next.Effects.Add("shock", shock, now)
				}
			}
		}
		if t.HP == 0 {
			if a.ID == "ashstaff" {
				r.Heal = 4
			}
			return r
		}
	}
	e := &t.Effects
	e.Add(a.Suffix, a.Power, now)
	bonus := 0
	if a.Rare {
		bonus = 2
	}
	switch a.ID {
	case "blowgun":
		e.Add("poison", 2+bonus, now)
	case "scalesickle":
		e.Add("poison", 1+bonus, now)
	case "impclaw":
		e.Mark = now + 4000
	case "maskedblade":
		t.Windup = 0
		r.Interrupt = true
	case "mudmace":
		e.SlowFor(.55, now+1600, now)
	case "icestaff":
		e.SlowFor(.6, now+1600, now)
	case "icehammer":
		e.Root = now + 450
	case "summonhorn":
		if !t.Boss {
			e.Fear = now + 1000
			t.Windup = 0
		}
	}
	return r
}
func (a Attack) Melee(origin, aim Point, targets []*Target) []*Target {
	var hits []*Target
	if a.Reach <= 0 {
		return nil
	}
	angle := origin.Angle(aim)
	for _, t := range targets {
		d := origin.Distance(t.Point)
		radius := 0.
		if t.Boss {
			radius = 28
		}
		if t.HP > 0 && d <= a.Reach+radius && (d <= max(radius, 12) || math.Cos(origin.Angle(t.Point)-angle) >= math.Cos(a.Arc/2)) {
			hits = append(hits, t)
		}
	}
	sort.SliceStable(hits, func(i, j int) bool { return origin.Distance(hits[i].Point) < origin.Distance(hits[j].Point) })
	if a.ID == "spear" && len(hits) > 1 {
		return hits[:1]
	}
	return hits
}

type Shot struct {
	Point
	ID        int64   `json:"id"`
	Angle     float64 `json:"angle"`
	Weapon    string  `json:"weapon"`
	Attack    Attack  `json:"-"`
	remaining float64
	hit       map[contactID]bool
}

func (a Attack) Fire(id int64, origin, aim Point) Shot {
	origin.Y += 4
	return Shot{origin, id, origin.Angle(aim), a.ID, a, a.Speed * float64(a.Life) / 1000, map[contactID]bool{}}
}

type Contact struct {
	Target   *Target
	Distance float64
	Point
}

// Raid goblins and characters have independent numeric ID spaces.
type contactID struct {
	id          int64
	raidSleeper bool
}

func (t *Target) contactID() contactID { return contactID{t.ID, t.Sleeping} }

// Fly sweeps the full segment including the terminal frame and sorts contacts by distance.
func (s *Shot) Fly(seconds float64, targets []*Target) ([]Contact, bool) {
	step := min(s.remaining, s.Attack.Speed*seconds)
	var contacts []Contact
	for _, t := range targets {
		if t.HP <= 0 || s.hit[t.contactID()] {
			continue
		}
		rx, ry, offset := 12., 12., 0.
		if t.Boss {
			rx, ry, offset = 39, 32, 6
		}
		u, v := math.Cos(s.Angle)/rx, math.Sin(s.Angle)/ry
		x, y := (t.X-s.X)/rx, (t.Y-s.Y-offset)/ry
		a, b, c := u*u+v*v, x*u+y*v, x*x+y*y-1
		disc := b*b - a*c
		if disc < 0 || b < 0 && c > 0 {
			continue
		}
		d := max(0, (b-math.Sqrt(disc))/a)
		if d <= step {
			contacts = append(contacts, Contact{t, d, s.Towards(s.Angle, d)})
		}
	}
	sort.SliceStable(contacts, func(i, j int) bool { return contacts[i].Distance < contacts[j].Distance })
	accepted := contacts[:0]
	for _, c := range contacts {
		if c.Distance > s.remaining {
			break
		}
		accepted = append(accepted, c)
		s.hit[c.Target.contactID()] = true
		if c.Target.Boss || s.Weapon != "crossbow" || len(s.hit) == 2 {
			s.remaining = 0
			break
		}
		s.remaining = min(s.remaining, c.Distance+32)
	}
	s.remaining -= step
	s.Point = s.Towards(s.Angle, step)
	return accepted, s.remaining > 0
}
