package world

import (
	"broarena/internal/combat"
	"fmt"
	"math"
	"math/rand/v2"
	"strconv"
)

type point = combat.Point
type monster struct {
	swing            int64
	direction, reach float64
	Returned         int64 `json:",omitempty"`
	combat.Target
	Kind, Key, Group                                       string
	Home                                                   point
	Next, Ability, Chase, Focus, Owner, Dash, Trail, Until int64
	Aim                                                    point
}
type spawn struct {
	DX, DY int
	Home   point
	Index  int
	Elite  bool
	Ready  int64
}
type encounter struct {
	neighbors    map[cell][]*monster
	blocks       map[tile]bool
	xp           map[int64]int
	chest, armor bool
	grove        *grove
	mobs         map[string]*monster
	groups       map[string]*spawn
	sequence     int64
	shots        map[string]*combat.Shot
	hazards      map[string]*hazard
	wave         int
	nextWave     int64
}
type stats struct {
	hp           int
	speed, reach float64
	cast, delay  int64
	damage       int
}

var types = map[string]stats{
	"goblin": {10, 36, 16, 400, 0, 10}, "slime": {10, 46, 0, 0, 280, 10}, "orc_warrior": {20, 68, 30, 450, 2000, 3}, "orc_shaman": {12, 36, 220, 900, 2100, 8},
	"skelet": {10, 32, 100, 420, 2200, 6}, "imp": {8, 74, 18, 0, 1400, 5}, "chort": {16, 40, 78, 380, 2100, 8}, "ogre": {28, 28, 30, 700, 2800, 12},
	"wogol": {14, 44, 22, 320, 1600, 4}, "masked_orc": {14, 46, 22, 280, 1500, 5}, "muddy": {12, 32, 18, 0, 1200, 3}, "ice_zombie": {14, 34, 22, 360, 1700, 6},
	"necromancer": {12, 36, 24, 500, 2400, 4}, "lizard": {10, 36, 110, 450, 1800, 4},
}
var regular = []string{"slime", "orc_warrior", "orc_shaman"}
var elite = []string{"skelet", "imp", "chort", "ogre", "wogol", "masked_orc", "muddy", "ice_zombie", "necromancer", "lizard"}

func (z *Zone) walk(x, y float64) bool {
	if !z.Terrain.walk(x, y) {
		return false
	}
	if z.encounter != nil {
		for _, a := range []float64{x - 5, x + 5} {
			for _, b := range []float64{y, y + 8} {
				cell := tile{int(a / 16), int(b / 16)}
				if z.blocks[cell] || z.grove != nil && z.grove.solid[cell] != nil {
					return false
				}
			}
		}
	}
	return true
}
func (z *Zone) protected(p point) bool {
	if z.Key.Map != "dense-forest" {
		return false
	}
	x, y := int(p.X/16), int(p.Y/16)
	return safe(x, y) || z.Terrain.tile(x, y) == '='
}
func (z *Zone) populate(now int64) {
	z.Objects = map[string]Object{}
	z.encounter = &encounter{mobs: map[string]*monster{}, groups: map[string]*spawn{}, shots: map[string]*combat.Shot{}, hazards: map[string]*hazard{}, nextWave: now}
	if z.Key.Map == "dense-forest" {
		z.grove = generate(z.Terrain)
	}
	z.blocks = obstacles(z.Terrain)
	idx := 0
	for _, o := range z.Terrain.Objects {
		pos := point{X: float64(o.X*16 + 8), Y: float64(o.Y*16 + 8)}
		switch o.Type {
		case "axe", "bow":
			z.Objects[o.ID] = Object{ID: o.ID, X: pos.X, Y: pos.Y, Kind: o.Type, Category: "pickup"}
		case "goblin":
			z.addMob(o.ID, "goblin", "", pos, 10, now+1800)
		case "spawn":
			i := idx
			idx++
			if z.grove == nil || z.protected(pos) || o.X >= 475 && o.X <= 638 && o.Y >= 131 && o.Y <= 317 {
				continue
			}
			s := &spawn{Home: pos, Index: i, Elite: o.X >= 171 && o.X <= 469 && o.Y >= 323 && o.Y <= 398}
			z.groups[o.ID] = s
			z.spawn(o.ID, s)
		}
	}
	if z.grove != nil {
		z.fillForest()
	}
}
func (z *Zone) addMob(key, kind, group string, pt point, hp int, now int64) {
	z.sequence++
	m := &monster{Target: combat.Target{ID: -z.sequence, Point: pt, HP: hp, MaxHP: hp}, Kind: kind, Key: key, Group: group, Home: pt, Until: now}
	z.mobs[key] = m
	z.showMob(m, pt)
}
func (z *Zone) showMob(m *monster, prev point) {
	z.Objects[m.Key] = Object{ID: m.Key, Category: "mob", Kind: m.Kind, X: m.X, Y: m.Y, HP: m.HP, Generation: -m.ID, VX: (m.X - prev.X) / Step.Seconds(), VY: (m.Y - prev.Y) / Step.Seconds(), Windup: m.Windup, Returned: m.Returned}
	if m.swing != 0 {
		o := z.Objects[m.Key]
		o.Swing, o.Angle, o.Reach = m.swing, m.direction, m.reach
		z.Objects[m.Key] = o
	}
}
func formation(key string, s *spawn, visit func(int, point, string)) {
	var h int32
	for _, r := range key {
		h = h*31 + r
	}
	n := 1 + int(math.Abs(float64(h)))%5
	kinds := regular
	if s.Elite {
		kinds = elite
	}
	for i := range n {
		pt := s.Home
		if n > 1 {
			pt = pt.Towards(float64(i)*2*math.Pi/float64(n), 18)
		}
		k := kinds[(s.Index+i)%len(kinds)]
		visit(i, pt, k)
	}
}
func (z *Zone) spawn(key string, s *spawn) {
	formation(key, s, func(i int, pt point, k string) {
		hp := types[k].hp
		if k == "ogre" {
			hp *= 5
		} else if s.Elite {
			hp *= 2
		}
		z.addMob(key+":"+strconv.Itoa(i), k, key, pt, hp, 0)
	})
	s.Ready = 0
}
func (z *Zone) waveStep(now int64) {
	if z.wave >= 5 || now < z.nextWave && len(z.mobs) > 0 {
		return
	}
	z.wave++
	z.nextWave = now + 60000
	points := [][2]int{{5, 5}, {34, 5}, {5, 34}, {34, 34}, {20, 5}, {20, 34}, {5, 20}, {34, 20}}
	pool := []string{"slime", "goblin", "orc_warrior", "orc_shaman"}
	if z.wave > 1 {
		pool = append(pool, elite...)
	}
	for i := range z.wave + 3 {
		k := pool[i]
		if z.wave > 1 {
			k = pool[rand.IntN(len(pool))]
		}
		pos := point{X: float64(points[i][0]*16 + 8), Y: float64(points[i][1]*16 + 8)}
		z.addMob(fmt.Sprintf("wave-%d-%d", z.wave, i), k, "", pos, types[k].hp, now)
	}
}
func (z *Zone) reap(now int64) {
	for k, m := range z.mobs {
		if m.HP > 0 {
			continue
		}
		delete(z.mobs, k)
		if m.Owner > 0 && z.Key.Map != "test-arena" {
			if z.xp == nil {
				z.xp = map[int64]int{}
			}
			z.xp[m.Owner] += 5
		}
		drop := func(kind, trophy string, offset float64) {
			z.sequence++
			key := "loot:" + strconv.FormatInt(z.sequence, 10)
			z.Objects[key] = Object{ID: key, X: m.X + offset, Y: m.Y + 8, Category: "pickup", Kind: kind, Trophy: trophy}
		}
		if z.Key.Map == "dense-forest" {
			if m.Kind == "slime" && rand.Float64() < .85 {
				drop("clump", "", -10)
			}
			if m.Kind == "orc_shaman" {
				drop("ear", "", -10)
			}
			for i, name := range elite {
				if name == m.Kind && rand.Float64() < .85 {
					drop("trophy", []string{"skull", "imp_claw", "chort_horn", "ogre_fang", "wogol_eye", "orc_mask", "mud", "ice_heart", "necro_ash", "lizard_scale"}[i], 10)
				}
			}
		}
		if rand.Float64() < .4 {
			drop("heal", "", 0)
		}
		delete(z.Objects, k)
		if m.Group != "" {
			alive := false
			for _, other := range z.mobs {
				if other.Group == m.Group {
					alive = true
					break
				}
			}
			if !alive {
				z.groups[m.Group].Ready = now + 180000
			}
		}
		if z.Key.Map == "first-hall" {
			z.Objects["ring"] = Object{ID: "ring", Kind: "ring", Category: "pickup", X: m.X, Y: m.Y}
		}
	}
}
func (z *Zone) simulate(now int64) {
	for id, o := range z.Objects {
		if o.Kind == "heal" {
			for _, p := range z.Players {
				if !p.Sleeping && p.HP > 0 && math.Hypot(p.X-o.X, p.Y-o.Y) <= 14 {
					p.HP = min(p.maxHealth(), p.HP+20)
					delete(z.Objects, id)
					break
				}
			}
		}
	}
	if z.grove != nil {
		if z.Tick%15 == 0 {
			z.regrow(now)
		}
		for k, s := range z.groups {
			if s.Ready > 0 && now >= s.Ready {
				z.spawn(k, s)
			}
		}
	}
	if len(z.Players) == 0 {
		return
	}
	if z.Key.Map == "wave-arena" {
		z.waveStep(now)
	}
	nearby := map[cell][]*Player{}
	for _, p := range z.Players {
		if p.HP <= 0 {
			continue
		}
		damage := p.effects.Tick(now)
		if p.Sleeping && p.sleepSafe {
			continue
		}
		p.HP = max(0, p.HP-damage)
		if c := p.casting; c != nil && now >= c.at {
			p.casting = nil
			if p.HP > 0 {
				z.strike(p, c.attack, c.aim, now)
			}
		}
		if p.HP > 0 && !z.protected(point{X: p.X, Y: p.Y}) {
			k := at(p.X, p.Y)
			nearby[k] = append(nearby[k], p)
		}
	}
	z.fly(now)
	z.reap(now)
	if z.grove != nil {
		if z.neighbors == nil {
			z.neighbors = make(map[cell][]*monster)
		}
		for k, b := range z.neighbors {
			clear(b)
			z.neighbors[k] = b[:0]
		}
		for _, m := range z.mobs {
			k := at(m.X, m.Y)
			z.neighbors[k] = append(z.neighbors[k], m)
		}
	}
	for _, m := range z.mobs {
		m.HP = max(0, m.HP-m.Effects.Tick(now))
		if m.HP == 0 {
			continue
		}
		prev := m.Point
		var target *Player
		rangePx := 110.
		if m.Kind == "goblin" {
			rangePx = 150
		}
		if m.Chase > now {
			rangePx = 220
		}
		c := at(m.X, m.Y)
		for x := c.x - 1; x <= c.x+1; x++ {
			for y := c.y - 1; y <= c.y+1; y++ {
				for _, p := range nearby[cell{x, y}] {
					d := math.Hypot(p.X-m.X, p.Y-m.Y)
					if p.HP > 0 && (d < rangePx || d == rangePx && target != nil && p.ID < target.ID) {
						target = p
						rangePx = d
					}
				}
			}
		}
		if z.grove != nil && z.shouldReturn(m) {
			m.returnHome(now)
		} else if m.Until <= now && m.Effects.Root <= now {
			z.think(m, target, rangePx, now)
		}
		if m.Returned == now && now != 0 {
			prev = m.Point
		}
		z.showMob(m, prev)
	}
	z.reap(now)
}
func (z *Zone) moveMob(m *monster, angle, speed float64, now int64) {
	if now < m.Effects.Slow {
		speed *= m.Effects.Factor
	}
	for _, turn := range []float64{0, .4, -.4, .85, -.85, 1.3, -1.3, 1.8, -1.8} {
		n := m.Towards(angle+turn, speed*Step.Seconds())
		if z.grove != nil && z.touchesSanctuary(m, n) {
			m.returnHome(now)
			return
		}
		if z.walk(n.X, n.Y) && z.roomFor(m, n) {
			m.Point = n
			return
		}
	}
}
func (z *Zone) think(m *monster, p *Player, d float64, now int64) {
	if p == nil || m.Distance(m.Home) > 1600 || m.Chase != 0 && now >= m.Chase {
		m.Windup = 0
		m.Focus = 0
		m.Chase = 0
		if z.grove != nil && z.patrol(m, now) {
			return
		}
		if m.Distance(m.Home) > 24 {
			z.moveMob(m, m.Angle(m.Home), 36, now)
		} else {
			z.moveMob(m, float64((now/1800+m.ID)*13), 12, now)
		}
		return
	}
	if m.Chase == 0 {
		m.Chase = now + 30000
	}
	if m.Focus != p.ID {
		m.Windup = 0
		m.Focus = p.ID
	}
	pt := point{X: p.X, Y: p.Y}
	a := m.Angle(pt)
	if m.Effects.Fear > now {
		m.Windup = 0
		z.moveMob(m, a+math.Pi, 42, now)
		return
	}
	st := types[m.Kind]
	speed := st.speed
	if d < 13 {
		speed = 0
	}
	if m.Dash > now {
		z.moveMob(m, m.Angle(m.Aim), 168, now)
		if m.Returned == now {
			return
		}
		if d <= 20 {
			m.swing, m.direction, m.reach = now, m.Angle(pt), 20
			p.hurt(8)
			m.Dash = 0
		}
		return
	}
	switch m.Kind {
	case "slime":
		if now >= m.Trail {
			z.hazard("trail", m.Point, now, 20000, combat.Attack{})
			m.Trail = now + 280
		}
		a += math.Pi / 2
		if d > 52 {
			a -= .55
		} else if d < 40 {
			a += .55
		}
	case "orc_shaman", "lizard", "skelet":
		hold := 64.
		if m.Kind == "orc_shaman" {
			hold = 96
		}
		if d < hold-10 {
			a += math.Pi
		} else if d < hold+12 {
			speed = 0
		}
	case "necromancer":
		if now >= m.Ability {
			for _, o := range z.mobs {
				if o != m && (o.Kind == "skelet" || o.Kind == "ice_zombie") && o.HP < o.MaxHP && o.Distance(m.Point) <= 96 {
					o.HP = min(o.MaxHP, o.HP+4)
					m.Ability = now + 3400
					break
				}
			}
		}
	case "wogol":
		if now >= m.Ability && d < 140 {
			for _, o := range z.mobs {
				if o != m && o.Distance(m.Point) < 96 {
					o.Trail = now + 1000
				}
			}
			m.Ability = now + 4200
		}
	}
	if m.Kind != "slime" && m.Trail > now {
		speed = 92
	}
	if speed > 0 {
		z.moveMob(m, a, speed, now)
		if m.Returned == now {
			return
		}
	}
	if m.Kind == "slime" || now < m.Next {
		return
	}
	if m.Kind == "goblin" && d > 16 {
		m.Windup = 0
	}
	if m.Windup == 0 && d <= st.reach {
		m.Windup = now + st.cast
		m.Aim = pt
	}
	if m.Windup == 0 || now < m.Windup {
		return
	}
	m.Windup = 0
	m.Next = now + st.delay
	switch m.Kind {
	case "chort":
		m.Dash = now + 280
		return
	case "orc_shaman", "skelet", "lizard":
		z.launch(combat.Attack{Owner: m.ID, Weapon: combat.Weapon{ID: m.Kind, Damage: st.damage, Speed: 150, Life: 1500}}, m.Point, m.Aim)
		return
	}
	m.swing, m.direction, m.reach = now, m.Angle(pt), st.reach
	if d > st.reach {
		return
	}
	n := st.damage
	switch m.Kind {
	case "goblin":
		if p.immune > now {
			return
		}
		p.immune = now + 1200
	case "imp":
		p.effects.Mark = now + 4000
	case "ogre":
		p.effects.Root = now + 450
	case "masked_orc":
		if (m.X-p.X)*float64(p.Facing) < 0 {
			n = 8
		}
	case "muddy":
		z.hazard("mud", m.Point, now, 5000, combat.Attack{})
	case "ice_zombie":
		p.effects.SlowFor(.6, now+1600, now)
	}
	p.hurt(n)
}
func (p *Player) hurt(n int) {
	if p.Sleeping && p.sleepSafe {
		return
	}
	p.HP = max(0, p.HP-max(1, n+p.effects.Bleed-p.gear.Defense))
}
