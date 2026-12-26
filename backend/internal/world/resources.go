package world

import (
	"broarena/internal/combat"
	"fmt"
	"math"
	"math/rand/v2"
)

// Initial placement follows ForestWorld in forest.ts. Match JS signed bitwise
// conversion and the rounded double product, including overflows.
func hash2(x, y int) int {
	n := uint32(x*374761393 + y*668265263)
	return int(math.Abs(float64(int32(int64(float64(int32(n^(n>>13))) * 1274126177)))))
}

type tile struct{ x, y int }
type Resource struct {
	Object
	TX, TY  int
	Respawn int64
}
type grove struct {
	nodes        map[string]*Resource
	solid        map[tile]*Resource
	reserved     map[tile]bool
	baseReserved map[tile]bool
	terrain      *Map
	changed      map[string]*Resource
}

func (m *Map) tile(x, y int) byte {
	if x < 0 || x >= m.Width || y < 0 || y >= m.Height {
		return '#'
	}
	return m.Tiles[y][x]
}
func village(x, y int) bool { return x >= 10 && x <= 86 && y >= 158 && y <= 242 }
func safe(x, y int) bool    { return village(x, y) || x >= 280 && x <= 360 && y >= 168 && y <= 232 }
func (g *grove) can(x, y int, regrow bool) bool {
	t := tile{x, y}
	if g.terrain.tile(x, y) != ',' || g.solid[t] != nil || g.reserved[t] {
		return false
	}
	radius := 1
	if regrow {
		if village(x, y) {
			return false
		}
		radius = 2
	}
	for j := y - radius; j <= y+radius; j++ {
		for i := x - radius; i <= x+radius; i++ {
			if g.terrain.tile(i, j) == '=' {
				return false
			}
		}
	}
	return true
}
func (g *grove) near(x, y, d int) bool {
	for j := y - d; j <= y+d; j++ {
		for i := x - d; i <= x+d; i++ {
			if g.solid[tile{i, j}] != nil {
				return true
			}
		}
	}
	return false
}
func (r *Resource) cells(fn func(tile)) {
	fn(tile{r.TX, r.TY})
	if r.Kind == "round" || r.Kind == "vein" {
		fn(tile{r.TX + 1, r.TY})
	}
	if r.Kind == "vein" {
		fn(tile{r.TX, r.TY + 1})
		fn(tile{r.TX + 1, r.TY + 1})
	}
}
func (g *grove) plant(x, y int, kind string, old *Resource) bool {
	r := Resource{TX: x, TY: y, Object: Object{ID: fmt.Sprintf("tree-%d-%d", x, y), Kind: kind, X: float64(x*16 + 8), Y: float64((y + 1) * 16), HP: 27}}
	if !g.can(x, y, old != nil) {
		return false
	}
	if kind == "round" && !g.can(x+1, y, old != nil) {
		r.Kind = []string{"oak", "pine"}[hash2(x, y)%2]
	}
	if r.Kind == "round" {
		r.X += 8
	}
	if kind == "vein" {
		ok := true
		r.cells(func(t tile) {
			if !g.can(t.x, t.y, old != nil) || old == nil && (village(t.x, t.y) || g.near(t.x, t.y, 2)) {
				ok = false
			}
		})
		if !ok {
			return false
		}
		r.ID = fmt.Sprintf("vein-%d-%d", x, y)
		r.HP = 54
		r.X += 8
		r.Y += 16
	}
	node := &r
	if old != nil {
		r.ID = old.ID
		r.Generation = old.Generation + 1
		*old = r
		node = old
	}
	g.nodes[r.ID] = node
	r.cells(func(t tile) { g.solid[t] = node })
	return true
}
func generate(m *Map) *grove {
	g := &grove{map[string]*Resource{}, map[tile]*Resource{}, map[tile]bool{}, nil, m, map[string]*Resource{}}
	for _, o := range m.Objects {
		d := 1
		switch o.Type {
		case "spawn", "house":
			d = 2
		case "player", "door", "crate":
		default:
			continue
		}
		for x := o.X - d; x <= o.X+d; x++ {
			for y := o.Y - d; y <= o.Y+d; y++ {
				g.reserved[tile{x, y}] = true
			}
		}
	}
	reserved := make(map[tile]bool)
	for k := range g.reserved {
		reserved[k] = true
	}
	for y := 22; y < m.Height-22; y += 34 {
		for x := 22; x < m.Width-22; x += 34 {
			n := hash2(x, y)
			cx, cy, r := x+n%9-4, y+n/9%9-4, 5+n%4
			if n%3 != 0 || m.tile(cx, cy) != ',' {
				continue
			}
			for i := -r; i <= r; i++ {
				for j := -r; j <= r; j++ {
					if i*i+j*j <= r*r {
						g.reserved[tile{cx + i, cy + j}] = true
					}
				}
			}
		}
	}
	for y := 0; y <= 130; y++ {
		for x := 166; x <= 474; x++ {
			g.reserved[tile{x, y}] = true
		}
	}
	dirs := []tile{{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {-1, 1}, {1, -1}, {-1, -1}}
	kinds := []string{"oak", "pine", "round"}
	for y := 8; y < m.Height-8; y += 15 {
		for x := 8; x < m.Width-8; x += 15 {
			n := hash2(x+3, y+5)
			a := tile{x + n%7 - 3, y + n/7%7 - 3}
			if n%7 == 0 || !g.can(a.x, a.y, false) || g.near(a.x, a.y, 4) {
				continue
			}
			q := []tile{a}
			seen := map[tile]bool{a: true}
			left := 8 + n%6
			for len(q) > 0 && left > 0 {
				t := q[0]
				q = q[1:]
				h := hash2(t.x, t.y)
				if g.plant(t.x, t.y, kinds[h%3], nil) {
					left--
				}
				for i := range dirs {
					d := dirs[(h+i)%8]
					b := tile{t.x + d.x, t.y + d.y}
					if !seen[b] && b.x >= 0 && b.y >= 0 && b.x < m.Width && b.y < m.Height {
						seen[b] = true
						q = append(q, b)
					}
				}
			}
		}
	}
	for y := 6; y < m.Height-6; y += 9 {
		for x := 6; x < m.Width-6; x += 9 {
			n := hash2(x+11, y+17)
			a, b := x+n%5-2, y+n/5%5-2
			if n%3 != 0 || !g.can(a, b, false) || g.near(a, b, 3) {
				continue
			}
			g.plant(a, b, kinds[n%2], nil)
			g.plant(a+1, b, "pine", nil)
			if n%2 == 1 {
				g.plant(a, b+1, "oak", nil)
			}
		}
	}
	for y := 5; y < m.Height-5; y += 6 {
		for x := 5; x < m.Width-5; x += 6 {
			n := hash2(x+29, y+13)
			a, b := x+n%3-1, y+n/3%3-1
			if n%2 == 0 && !g.near(a, b, 2) {
				g.plant(a, b, kinds[(n+2)%3], nil)
			}
		}
	}
	for y := 10; y < m.Height-10; y += 18 {
		for x := 10; x < m.Width-10; x += 18 {
			n := hash2(x+71, y+43)
			if n%5 == 0 {
				g.plant(x+n%7-3, y+n/7%7-3, "vein", nil)
			}
		}
	}
	g.reserved = reserved
	g.baseReserved = make(map[tile]bool, len(reserved))
	for k := range reserved {
		g.baseReserved[k] = true
	}
	return g
}
func (z *Zone) harvest(p *Player, w combat.Weapon, aim combat.Point, now int64) {
	g := z.grove
	if g == nil || w.Resource == 0 {
		return
	}
	var best *Resource
	d := w.Reach + 12
	for y := int(p.Y/16) - 5; y <= int(p.Y/16)+5; y++ {
		for x := int(p.X/16) - 5; x <= int(p.X/16)+5; x++ {
			r := g.solid[tile{x, y}]
			if r == nil || (w.ID == "pickaxe") != (r.Kind == "vein") {
				continue
			}
			reach := w.Reach + 8
			if r.Kind == "vein" {
				reach += 2
			}
			if math.Hypot(r.X-p.X, r.Y-8-p.Y) > reach {
				continue
			}
			if gap := math.Hypot(aim.X-r.X, aim.Y-r.Y); gap < d {
				best = r
				d = gap
			}
		}
	}
	if best == nil {
		return
	}
	best.HP = max(0, best.HP-w.Resource)
	g.changed[best.ID] = best
	if best.HP == 0 {
		best.cells(func(t tile) { delete(g.solid, t) })
		best.Respawn = now + 60000
		kind, n := "wood", 15
		if best.Kind == "vein" {
			best.Respawn = now + 30000
			kind, n = "ore", 2
		}
		id := fmt.Sprintf("loot:%s:%d", best.ID, best.Generation)
		z.Objects[id] = Object{ID: id, Kind: kind, X: best.X, Y: best.Y, Count: n, Category: "pickup"}
	}
	z.Objects[best.ID] = best.Object
}
func (z *Zone) regrow(now int64) {
	g := z.grove
	for _, r := range g.changed {
		if r.Respawn == 0 || r.Respawn > now {
			continue
		}
		oldX, oldY := r.X, r.Y
		for range 80 {
			x, y := 6+rand.IntN(g.terrain.Width-12), 6+rand.IntN(g.terrain.Height-12)
			if r.Kind == "vein" {
				if inMine(r.TX, r.TY) {
					x, y = 172+rand.IntN(296), 6+rand.IntN(118)
				} else if inMine(x, y) {
					continue
				}
				if !g.oreSite(x, y) {
					continue
				}
			}
			if g.plant(x, y, r.Kind, r) {
				id := "gone:" + r.ID
				if _, ok := z.Objects[id]; !ok {
					z.Objects[id] = Object{ID: id, Kind: "removed", X: oldX, Y: oldY}
				}
				z.Objects[r.ID] = r.Object
				break
			}
		}
		if r.Respawn != 0 {
			r.Respawn = now + 1000
		}
	}
}
