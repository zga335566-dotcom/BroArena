package world

import (
	"broarena/internal/combat"
	"maps"
	"slices"
)

// Match the village's 20 px outer strip and the forest's 12 px road margin.
func (z *Zone) touchesSanctuary(m *monster, p point) bool {
	w, top, bottom := 6., 0., 10.
	switch m.Kind {
	case "slime", "skelet", "imp", "mud", "ice_zombie":
		top, bottom = 3, 7
	case "ogre":
		w, bottom = 9, 14
	}
	l, r, t, b := p.X-w, p.X+w, p.Y-top, p.Y+bottom
	if r >= 10*16-20 && l <= 87*16+20 && b >= 158*16-20 && t <= 243*16+20 {
		return true
	}
	if r >= 280*16 && l <= 361*16 && b >= 168*16 && t <= 233*16 {
		return true
	}
	for y := int(t-12) / 16; y <= int(b+12)/16; y++ {
		for x := int(l-12) / 16; x <= int(r+12)/16; x++ {
			if z.Terrain.tile(x, y) != '=' {
				continue
			}
			dx := max(0., float64(x*16)-r, l-float64((x+1)*16))
			dy := max(0., float64(y*16)-b, t-float64((y+1)*16))
			if dx*dx+dy*dy <= 144 {
				return true
			}
		}
	}
	return false
}

func (z *Zone) shouldReturn(m *monster) bool {
	if z.touchesSanctuary(m, m.Point) {
		return true
	}
	p := z.Players[m.Focus]
	return m.Chase != 0 && p != nil && p.HP > 0 && z.protected(point{X: p.X, Y: p.Y})
}

func (m *monster) returnHome(now int64) {
	m.swing = 0
	m.Point = m.Home
	m.HP = m.MaxHP
	m.Effects = combat.Effects{}
	m.Windup, m.Chase, m.Focus, m.Owner, m.Dash, m.Trail = 0, 0, 0, 0, 0, 0
	m.Aim = point{}
	m.Returned = now
}

// Check the entire formation, even when some members are waiting to respawn.
func (z *Zone) routeFits(key string, s spawn) bool {
	ok := true
	formation(key, &s, func(_ int, p point, kind string) {
		m := monster{Kind: kind}
		for i := 0; ok && i <= 128; i += 4 {
			at := point{X: p.X + float64(i*s.DX), Y: p.Y + float64(i*s.DY)}
			ok = !z.touchesSanctuary(&m, at)
			if s.DX == 0 && s.DY == 0 {
				break
			}
		}
	})
	return ok
}

func (z *Zone) alignRoutes() {
	for _, key := range slices.Sorted(maps.Keys(z.groups)) {
		s := z.groups[key]
		if z.routeFits(key, *s) {
			continue
		}
		x, y := int(s.Home.X/16), int(s.Home.Y/16)
	search:
		for radius := 1; radius <= 14; radius++ {
			for dy := -radius; dy <= radius; dy++ {
				for dx := -radius; dx <= radius; dx++ {
					if dx != -radius && dx != radius && dy != -radius && dy != radius {
						continue
					}
					candidate := *s
					candidate.Home.X += float64(dx * 16)
					candidate.Home.Y += float64(dy * 16)
					if !z.routeFits(key, candidate) {
						continue
					}
					clear := true
					for j := 0; j <= 8; j++ {
						if !z.clearing(x+dx+j*s.DX, y+dy+j*s.DY, false) {
							clear = false
							break
						}
					}
					if !clear {
						continue
					}
					*s = candidate
					z.reservePack(s)
					for _, m := range z.mobs {
						if m.Group != key {
							continue
						}
						idle := m.Point == m.Home || z.touchesSanctuary(m, m.Point)
						m.Home.X += float64(dx * 16)
						m.Home.Y += float64(dy * 16)
						if idle {
							m.Point = m.Home
							z.showMob(m, m.Point)
						}
					}
					break search
				}
			}
		}
	}
}
