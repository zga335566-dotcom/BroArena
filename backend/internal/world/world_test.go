package world

import (
	"math"
	"testing"
	"time"
)

func TestAccess(t *testing.T) {
	for _, tc := range []struct {
		mode Mode
		a, b int64
		same bool
	}{{Solo, 1, 1, false}, {Party, 1, 1, true}, {Party, 1, 2, false}, {Open, 0, 1, true}} {
		a, e := Resolve("map", tc.mode, 1, tc.a)
		b, f := Resolve("map", tc.mode, 2, tc.b)
		if e != nil || f != nil || (a == b) != tc.same {
			t.Fatal(tc)
		}
	}
	if _, e := Resolve("map", Party, 1, 0); e == nil {
		t.Fatal("no party")
	}
}
func TestMovement(t *testing.T) {
	maps, e := Load("../../../public/maps", "../../zones.json")
	if e != nil {
		t.Fatal(e)
	}
	for _, m := range maps {
		x, y, e := m.Spawn()
		if e != nil || !m.walk(x, y) {
			t.Fatal(m.ID)
		}
	}
	p := &Player{Position: Position{HP: 100, X: 120, Y: 136}}
	z := Zone{Terrain: maps["first-hall"], Players: map[int64]*Player{1: p}}
	now := time.Now()
	i := Input{Type: "move", Seq: 1, DX: 1, DY: 1}
	if !p.Apply(i, now) || p.Apply(i, now) || p.Apply(Input{Type: "move", Seq: 2, DX: 3}, now) {
		t.Fatal("validation")
	}
	z.Advance(now)
	if math.Abs(math.Hypot(p.X-120, p.Y-136)-2.6) > .001 {
		t.Fatal("diagonal")
	}
	prev := p.Position
	z.Advance(now.Add(time.Second))
	if prev != p.Position {
		t.Fatal("timeout")
	}
	p.X = 21
	p.Apply(Input{Type: "move", Seq: 2, DX: -1}, now)
	z.Advance(now)
	if p.X != 21 {
		t.Fatal("wall")
	}
}
