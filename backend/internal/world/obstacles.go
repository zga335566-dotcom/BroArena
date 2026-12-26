package world

// Match the village footprints in src/game/village.ts, including south doors.
func obstacles(m *Map) map[tile]bool {
	walls := map[tile]bool{}
	for _, o := range m.Objects {
		switch o.Type {
		case "crate", "column", "chest":
			walls[tile{o.X, o.Y}] = true
		}
	}
	if m.ID != "dense-forest" {
		return walls
	}
	for _, b := range [][5]int{{13, 160, 10, 10, 0}, {64, 208, 10, 10, 1}, {26, 162, 8, 6, 0}, {38, 164, 7, 7, 1}, {50, 163, 5, 4, 0}, {76, 162, 6, 6, 1}, {14, 214, 7, 5, 0}, {26, 212, 6, 6, 1}, {36, 210, 4, 7, 0}, {44, 214, 5, 5, 1}, {54, 216, 2, 3, 0}, {76, 214, 4, 4, 0}} {
		w, h := b[2], b[3]
		inside := func(x, y int) bool {
			if x < 0 || y < 0 || x >= w || y >= h {
				return false
			}
			dx, dy := float64(2*x-w+1)/float64(w), float64(2*y-h+1)/float64(h)
			return b[4] == 0 || dx*dx+dy*dy <= 1.05
		}
		for x := range w {
			for y := range h {
				if inside(x, y) && !(x == w/2 && y == h-1) && (!inside(x-1, y) || !inside(x+1, y) || !inside(x, y-1) || !inside(x, y+1)) {
					walls[tile{b[0] + x, b[1] + y}] = true
				}
			}
		}
	}
	return walls
}
func (z *Zone) roomFor(m *monster, n point) bool {
	// Include the maximum movement within this tick (dash < 6 px).
	if z.neighbors != nil {
		for x := int(n.X-20) / cellSize; x <= int(n.X+20)/cellSize; x++ {
			for y := int(n.Y-20) / cellSize; y <= int(n.Y+20)/cellSize; y++ {
				for _, o := range z.neighbors[cell{x, y}] {
					if o != m && o.HP > 0 && o.Distance(n) < 12 && o.Distance(n) < o.Distance(m.Point) {
						return false
					}
				}
			}
		}
		return true
	}
	for _, other := range z.mobs {
		if other == m || other.HP <= 0 {
			continue
		}
		dx, dy := other.X-n.X, other.Y-n.Y
		if dx*dx+dy*dy < 144 && other.Distance(n) < other.Distance(m.Point) {
			return false
		}
	}
	return true
}
