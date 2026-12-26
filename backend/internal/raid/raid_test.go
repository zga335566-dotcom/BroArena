package raid

import (
	"broarena/internal/combat"
	"testing"
)

func TestPhases(t *testing.T) {
	r := New(0)
	p := &Target{ID: 1, Point: center, HP: 100}
	players := []*Target{p}
	if r.Boss.HP != 500 {
		t.Fatal("phase one")
	}
	for i, name := range names {
		now := int64(4000 + i*5000)
		if i == 3 {
			r.Boss.Physical(500, 0, now)
			r.resolve(now)
			if r.Phase != 2 || r.Boss.HP != 700 || len(r.Areas) > 0 {
				t.Fatal("phase two")
			}
		}
		r.warn(now, players)
		if r.Attack != name || len(r.Areas) == 0 || r.Impact <= now {
			t.Fatal(name)
		}
		p.Point = r.Areas[0].Towards(0, r.Areas[0].Inner+1)
		p.HP = 100
		r.Tick(r.Impact, .033, players)
		if p.HP >= 100 {
			t.Fatal(name, "no damage")
		}
	}
	r.Boss.Physical(700, 0, 40000)
	r.resolve(40000)
	if r.Ends != 70000 || len(r.Mobs) != 0 || r.Boss.HP != 0 {
		t.Fatal("victory")
	}
}
func TestSeparation(t *testing.T) {
	for _, pos := range []Point{{X: 224, Y: 160}, {X: 24, Y: 160}, {X: 24, Y: 24}} {
		r := New(0)
		p := &Target{Point: pos, HP: 10000, ID: 1}
		r.summon(0)
		r.summon(0)
		for i := range 700 {
			r.chase(int64(i*33), 1./30, []*Target{p})
		}
		if len(r.Mobs) != 16 || p.HP == 10000 {
			t.Fatal("swarm")
		}
		for i, m := range r.Mobs {
			for _, other := range r.Mobs[:i] {
				if m.Distance(other.Point) < 15 {
					t.Fatal("overlap", pos, m, other)
				}
			}
		}
	}
}
func TestAllySafety(t *testing.T) {
	r := New(0)
	w, _ := combat.Lookup("poisonstaff")
	a := combat.Attack{Weapon: w}
	p := &Target{ID: 1, Point: center, HP: 100}
	q := &Target{ID: 2, Point: center, HP: 100}
	r.Strike(0, p, a, center)
	r.Tick(1400, .03, []*Target{p, q})
	if p.Effects.Poison != 5 || q.Effects.Poison != 0 || r.Boss.Effects.Poison != 5 {
		t.Fatal("poison")
	}
}
