package world

import (
	"os"
	"testing"
)

func TestSanctuaryRoutes(t *testing.T) {
	z := forestZone(t)
	if path := os.Getenv("BROARENA_ROUTES"); path != "" {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = z.restore(data); err != nil {
			t.Fatal(err)
		}
		t.Log(len(z.groups), len(z.mobs))
	}
	for k, s := range z.groups {
		if !z.routeFits(k, *s) {
			t.Error(k)
		}
	}
	for _, m := range z.mobs {
		s := z.groups[m.Group]
		for i := 0; i <= 128; i++ {
			p := m.Home
			p.X += float64(s.DX * i)
			p.Y += float64(s.DY * i)
			if z.touchesSanctuary(m, p) {
				t.Errorf("%s %v %d %d %d", m.Key, m.Home, s.DX, s.DY, i)
				break
			}
		}
	}
}

func TestSanctuaryReturn(t *testing.T) {
	z := forestZone(t)
	m := z.mobs["spawn-26:0"]
	p := &Player{ID: 1, Position: Position{X: 800, Y: 3200, HP: 100}}
	z.Players[1] = p
	for _, pos := range []point{{X: 134, Y: 3000}, {X: 1418, Y: 3000}, {X: 770, Y: 2498}, {X: 770, Y: 3908}, {X: 134, Y: 3908}, {X: 4474, Y: 3000}} {
		m.Point = pos
		m.HP = 1
		m.Windup = 9000
		m.Effects.Root = 9999
		m.Dash = 5000
		z.simulate(1000)
		o := z.Objects[m.Key]
		if m.Point != m.Home || m.HP != m.MaxHP || m.Windup != 0 || m.Dash != 0 || o.VX != 0 || o.VY != 0 || o.Returned != 1000 {
			t.Fatalf("%v: %+v", pos, m)
		}
	}
	m.Point = point{X: 105, Y: 3880}
	m.Focus = 1
	m.Chase = 8000
	z.simulate(2000)
	if m.Point != m.Home || m.Focus != 0 || m.Chase != 0 || m.Returned != 2000 {
		t.Fatal("chased player reached safety", m)
	}
	m.Point = point{X: 133.5, Y: 3000}
	z.moveMob(m, 0, 36, 3000)
	if m.Point != m.Home || m.Returned != 3000 {
		t.Fatal("crossing")
	}
}
