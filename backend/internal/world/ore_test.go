package world

import (
	"broarena/internal/combat"
	"testing"
	"time"
)

func oreCount(z *Zone) (total, mine int) {
	for _, r := range z.grove.nodes {
		if r.Kind == "vein" {
			total++
			if inMine(r.TX, r.TY) {
				mine++
			}
		}
	}
	return
}

func TestOre(t *testing.T) {
	z := forestZone(t)
	z.stockOre()
	check := func(z *Zone) {
		t.Helper()
		if n, m := oreCount(z); n != 72 || m != 24 {
			t.Fatal(n, m)
		}
		for k, r := range z.grove.nodes {
			if r.Kind != "vein" {
				continue
			}
			if z.Objects[k] != r.Object {
				t.Fatal("invisible", k)
			}
			if r.HP > 0 {
				r.cells(func(c tile) {
					if z.grove.solid[c] != r {
						t.Fatal("collision", k)
					}
				})
			}
		}
	}
	check(z)
	w, _ := combat.Lookup("pickaxe")
	now := time.Now().UnixMilli()
	for id, r := range z.grove.nodes {
		if r.Kind != "vein" || !inMine(r.TX, r.TY) {
			continue
		}
		t.Log(id, r.X, r.Y)
		p := &Player{Position: Position{X: r.X, Y: r.Y + 12}}
		for range 3 {
			z.harvest(p, w, point{X: r.X, Y: r.Y}, now)
		}
		if r.HP != 0 || r.Respawn != now+30000 || z.Objects["loot:"+id+":0"].Count != 2 {
			t.Fatal(r)
		}
		data, err := z.checkpoint()
		if err != nil {
			t.Fatal(err)
		}
		z = forestZone(t)
		if err = z.restore(data); err != nil {
			t.Fatal(err)
		}
		z.stockOre()
		check(z)
		z.regrow(now + 29999)
		if z.Objects[id].HP != 0 {
			t.Fatal("early")
		}
		z.regrow(now + 30000)
		if z.Objects[id].HP != 54 || z.Objects[id].Generation != 1 {
			t.Fatal("no regrowth")
		}
		check(z)
		return
	}
	t.Fatal("missing mine")
}
