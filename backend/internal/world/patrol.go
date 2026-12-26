package world

import "fmt"

const forestPacks = 200

// Keep the whole formation clear of roads, protected areas and trees.
func (z *Zone) clearing(x, y int, reserve bool) bool {
	for j := y - 1; j <= y+2; j++ {
		for i := x - 1; i <= x+1; i++ {
			t := tile{i, j}
			if reserve {
				z.grove.reserved[t] = true
				continue
			}
			if z.Terrain.tile(i, j) != ',' || safe(i, j) || (i >= 475 && i <= 638 && j >= 131 && j <= 317) || z.blocks[t] || z.grove.solid[t] != nil || z.grove.reserved[t] {
				return false
			}
		}
	}
	return true
}

func (z *Zone) reservePack(s *spawn) {
	for i := 0; i <= 8; i++ {
		z.clearing(int(s.Home.X/16)+i*s.DX, int(s.Home.Y/16)+i*s.DY, true)
	}
}

// Fill the largest gaps first. Existing groups, their cooldowns and loot
// survive an upgrade. Persist the chosen routes with their groups.
func (z *Zone) fillForest() {
	defer z.alignRoutes()
	for _, s := range z.groups {
		z.reservePack(s)
	}
	if len(z.groups) >= forestPacks {
		return
	}
	type site struct{ x, y, d int }
	sites := []site{}
	for y := 7; y < z.Terrain.Height-6; y += 3 {
		for x := 7; x < z.Terrain.Width-6; x += 3 {
			if z.clearing(x, y, false) {
				sites = append(sites, site{x, y, 1 << 30})
			}
		}
	}
	mark := func(x, y int) {
		for i, p := range sites {
			dx, dy := p.x-x, p.y-y
			sites[i].d = min(p.d, dx*dx+dy*dy)
		}
	}
	for _, s := range z.groups {
		mark(int(s.Home.X/16), int(s.Home.Y/16))
	}
	for len(z.groups) < forestPacks {
		best := site{d: 15 * 15}
		for _, p := range sites {
			if p.d > best.d {
				best = p
			}
		}
		x, y := best.x, best.y
		if x == 0 {
			break
		}
		mark(x, y)
		idx := len(z.groups)
		s := &spawn{Home: point{X: float64(x*16 + 8), Y: float64(y*16 + 8)}, Index: idx, Elite: x >= 171 && x <= 469 && y >= 323 && y <= 398}
		if idx%3 == 0 {
			dirs := [4]tile{{1, 0}, {0, 1}, {-1, 0}, {0, -1}}
			for i := range dirs {
				dir := dirs[(i+idx)%4]
				clear := true
				for j := 1; j <= 8; j++ {
					if !z.clearing(x+j*dir.x, y+j*dir.y, false) {
						clear = false
						break
					}
				}
				if clear {
					s.DX, s.DY = dir.x, dir.y
					break
				}
			}
		}
		key := fmt.Sprintf("grove-%d", idx)
		z.groups[key] = s
		z.reservePack(s)
		z.spawn(key, s)
	}
}

func (z *Zone) patrol(m *monster, now int64) bool {
	s := z.groups[m.Group]
	if s == nil || (s.DX == 0 && s.DY == 0) {
		return false
	}
	target := m.Home
	if (now/10000+int64(s.Index))%2 == 0 {
		target.X += 128 * float64(s.DX)
		target.Y += 128 * float64(s.DY)
	}
	if m.Distance(target) > 1 {
		z.moveMob(m, m.Angle(target), 20, now)
	}
	return true
}
