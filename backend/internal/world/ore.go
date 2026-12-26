package world

import (
	"fmt"
	"math/rand/v2"
)

func inMine(x, y int) bool { return x >= 171 && x < 469 && y >= 1 && y < 125 }

// Populate only after loading the existing checkpoint and reserving patrols.
// Count depleted veins too, so rejoining cannot bypass the respawn timer.
func (z *Zone) stockOre() {
	g := z.grove
	if g == nil {
		return
	}
	count, mine := 0, 0
	for id, r := range g.nodes {
		if r.Kind != "vein" {
			continue
		}
		z.Objects[id] = r.Object
		count++
		if inMine(r.TX, r.TY) {
			mine++
		}
	}
	rng := rand.New(rand.NewPCG(721, 39))
	for tries := 0; count < 72 && tries < 20000; tries++ {
		x, y := 6+rng.IntN(g.terrain.Width-12), 6+rng.IntN(g.terrain.Height-12)
		if mine < 24 {
			x, y = 172+rng.IntN(296), 6+rng.IntN(118)
		} else if inMine(x, y) {
			continue
		}
		id := fmt.Sprintf("vein-%d-%d", x, y)
		if g.nodes[id] != nil || !g.oreSite(x, y) || !g.plant(x, y, "vein", nil) {
			continue
		}
		r := g.nodes[id]
		g.changed[id] = r
		z.Objects[id] = r.Object
		count++
		if inMine(x, y) {
			mine++
		}
	}
}

func (g *grove) oreSite(x, y int) bool {
	if safe(x, y) || safe(x+1, y+1) || safe(x+1, y) || safe(x, y+1) {
		return false
	}
	for j := y - 10; j <= y+10; j++ {
		for i := x - 10; i <= x+10; i++ {
			if r := g.solid[tile{i, j}]; r != nil && r.Kind == "vein" {
				return false
			}
		}
	}
	return true
}
