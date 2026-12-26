package world

import (
	"encoding/json"
	"math/rand/v2"
	"testing"
	"time"
)

func TestCrossing(t *testing.T) {
	z := Zone{Players: map[int64]*Player{}, Objects: map[string]Object{}}
	for id, x := range []float64{255, 254, 256, 1024} {
		z.Players[int64(id)] = &Player{ID: int64(id), Position: Position{X: x, Y: 10}}
	}
	z.Objects["a"] = Object{ID: "a", X: 1024, Y: 10}
	frames := map[int64]*Snapshot{}
	send := func() { z.views(time.Now(), func(id int64, f *Snapshot) { frames[id] = f }) }
	send()
	old := frames[0]
	if old != frames[1] || len(old.Players) != 3 || len(old.Objects) != 0 || len(frames[2].Players) != 4 || len(frames[2].Objects) != 1 {
		t.Fatal("boundary")
	}
	z.Players[0].X = 256
	send()
	if frames[0] != frames[2] || len(frames[0].Objects) != 1 || old.Players[0].X != 255 {
		t.Fatal("arrival")
	}
	delete(z.Players, 3)
	z.Objects["a"] = Object{ID: "a", X: 1024, Y: 2048}
	send()
	if len(frames[0].Players) != 3 || len(frames[0].Objects) != 0 {
		t.Fatal("departure")
	}
}
func TestLargeMap(t *testing.T) {
	z := Zone{Players: map[int64]*Player{}, Objects: map[string]Object{}}
	rng := rand.New(rand.NewPCG(3, 7))
	for id := range int64(1000) {
		z.Players[id] = &Player{ID: id, Position: Position{X: rng.Float64() * 10240, Y: rng.Float64() * 6400, Map: "dense-forest", HP: 100}}
	}
	for id := range 500 {
		key := string(rune(1000 + id))
		z.Objects[key] = Object{ID: key, Kind: "mob", X: rng.Float64() * 10240, Y: rng.Float64() * 6400}
	}
	all := Snapshot{}
	for _, p := range z.Players {
		all.Players = append(all.Players, *p)
	}
	for _, o := range z.Objects {
		all.Objects = append(all.Objects, o)
	}
	size := func(f *Snapshot) int {
		data, e := json.Marshal(f)
		if e != nil {
			t.Fatal(e)
		}
		return len(data)
	}
	full := size(&all) * len(z.Players)
	total, seen := 0, 0
	z.views(time.Now(), func(id int64, f *Snapshot) {
		seen++
		total += size(f)
		a := z.Players[id]
		c := at(a.X, a.Y)
		near := func(x, y float64) bool {
			b := at(x, y)
			return b.x >= c.x-margin && b.x <= c.x+margin && b.y >= c.y-margin && b.y <= c.y+margin
		}
		n, m := 0, 0
		for _, p := range z.Players {
			if near(p.X, p.Y) {
				n++
			}
		}
		for _, o := range z.Objects {
			if near(o.X, o.Y) {
				m++
			}
		}
		if len(f.Players) != n || len(f.Objects) != m {
			t.Fatal("missing")
		}
		for _, p := range f.Players {
			if !near(p.X, p.Y) {
				t.Fatal("far player")
			}
		}
		for _, o := range f.Objects {
			if !near(o.X, o.Y) {
				t.Fatal("far object")
			}
		}
	})
	if seen != 1000 || total >= full/10 {
		t.Fatal(seen, total, full)
	}
	t.Logf("full=%d local=%d saved=%.2f%%", full, total, 100*(1-float64(total)/float64(full)))
}
