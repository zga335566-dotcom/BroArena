package world

import (
	"broarena/internal/combat"
	"crypto/sha256"
	"fmt"
	"sort"
	"strings"
	"testing"
)

func forestZone(t *testing.T) *Zone {
	maps, e := Load("../../../public/maps", "../../zones.json")
	if e != nil {
		t.Fatal(e)
	}
	z := &Zone{Terrain: maps["dense-forest"], Key: Key{Map: "dense-forest", Mode: Open}, Players: map[int64]*Player{}}
	z.populate(0)
	return z
}
func TestForestRespawnAfterRestore(t *testing.T) {
	z := forestZone(t)
	const group = "spawn-26"
	count := func(z *Zone) int {
		n := 0
		for _, m := range z.mobs {
			if m.Group == group {
				n++
			}
		}
		return n
	}
	n := count(z)
	if n < 2 {
		t.Fatal("missing pack")
	}
	z.mobs[group+":0"].HP = 0
	z.reap(1000)
	if z.groups[group].Ready != 0 {
		t.Fatal("respawn while pack alive")
	}
	for _, m := range z.mobs {
		if m.Group == group {
			m.HP = 0
		}
	}
	z.reap(2000)
	data, err := z.checkpoint()
	if err != nil {
		t.Fatal(err)
	}
	z = forestZone(t)
	if err = z.restore(data); err != nil {
		t.Fatal(err)
	}
	z.simulate(181999)
	if count(z) != 0 {
		t.Fatal("early respawn")
	}
	z.simulate(182000)
	if count(z) != n || z.groups[group].Ready != 0 {
		t.Fatal("pack did not return")
	}
}

func TestForestLayout(t *testing.T) {
	z := forestZone(t)
	var lines []string
	for _, r := range z.grove.nodes {
		lines = append(lines, fmt.Sprintf("%s:%d:%d", r.Kind, r.TX, r.TY))
	}
	sort.Strings(lines)
	hash := fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join(lines, "\n"))))
	patrols := 0
	for _, s := range z.groups {
		if s.DX != 0 || s.DY != 0 {
			patrols++
		}
	}
	t.Log(len(z.groups), len(z.mobs), patrols)
	if hash != "f43b80c8dc3f5d9875b05f39ec6c929ce9824e0823114ae7cc8be6e039ced4b8" || len(z.mobs) < 500 || len(z.mobs) > 650 || len(z.groups) != forestPacks || patrols < 10 {
		t.Fatal(hash, len(lines), len(z.mobs), len(z.groups))
	}
}
func TestResourceRace(t *testing.T) {
	z := forestZone(t)
	var r *Resource
	for _, node := range z.grove.nodes {
		if node.Kind == "oak" {
			r = node
			break
		}
	}
	if r == nil {
		t.Fatal("oak")
	}
	x, y := r.X, r.Y
	a := &Player{ID: 1, Position: Position{HP: 100, X: x, Y: y + 1}}
	b := &Player{ID: 2, Position: a.Position}
	w, _ := combat.Lookup("axe")
	for _, p := range []*Player{a, b, a, b} {
		z.harvest(p, w, point{X: x, Y: y}, 100)
	}
	loot := 0
	for _, o := range z.Objects {
		if o.Kind == "wood" {
			loot += o.Count
		}
	}
	if loot != 15 || r.HP != 0 {
		t.Fatal(loot, r)
	}
	z.regrow(60099)
	if r.HP != 0 {
		t.Fatal("early")
	}
	z.regrow(60100)
	if r.HP != 27 || r.Generation != 1 {
		t.Fatal("regrow")
	}
}
