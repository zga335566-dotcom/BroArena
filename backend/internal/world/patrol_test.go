package world

import (
	"encoding/json"
	"os"
	"testing"
)

func TestForestUpgrade(t *testing.T) {
	z := forestZone(t)
	var data []byte
	var err error
	if path := os.Getenv("BROARENA_LEGACY_FOREST"); path != "" {
		data, err = os.ReadFile(path)
	} else {
		for k, s := range z.groups {
			if s.Index >= 48 && k[:5] == "grove" {
				delete(z.groups, k)
			}
		}
		for k, m := range z.mobs {
			if z.groups[m.Group] == nil {
				delete(z.mobs, k)
			}
		}
		z.groups["spawn-26"].Ready = 999999
		for k, m := range z.mobs {
			if m.Group == "spawn-26" {
				delete(z.mobs, k)
			}
		}
		data, err = z.checkpoint()
	}
	if err != nil {
		t.Fatal(err)
	}
	var old checkpoint
	if err = json.Unmarshal(data, &old); err != nil {
		t.Fatal(err)
	}
	z = forestZone(t)
	if err = z.restore(data); err != nil {
		t.Fatal(err)
	}
	if len(z.groups) != 200 || len(z.mobs) != len(old.Mobs)+455 {
		t.Fatal(len(z.mobs))
	}
	for k, m := range old.Mobs {
		if n := z.mobs[k]; n == nil || n.ID != m.ID || n.Point != m.Point || n.HP != m.HP {
			t.Fatal(k)
		}
	}
	for k, s := range old.Groups {
		if *z.groups[k] != *s {
			t.Fatal(k)
		}
	}
	for k, o := range old.Objects {
		if z.Objects[k] != o {
			t.Fatal(k)
		}
	}
	data, err = z.checkpoint()
	if err != nil {
		t.Fatal(err)
	}
	next := forestZone(t)
	if err = next.restore(data); err != nil || len(next.mobs) != len(z.mobs) || next.sequence != z.sequence {
		t.Fatal("duplicate population", err)
	}
	t.Log(len(old.Groups), len(z.groups), len(old.Mobs), len(z.mobs))
}

func TestPatrolRoundTrip(t *testing.T) {
	z := forestZone(t)
	z.Players[1] = &Player{ID: 1, Position: Position{X: 776, Y: 3208, HP: 100}}
	for i := 0; i < 600; i++ {
		z.simulate(int64(i) * 1000 / 30)
		for _, m := range z.mobs {
			if z.protected(m.Point) {
				t.Fatalf("protected %s", m.Key)
			}
			if i != 299 && i != 599 {
				continue
			}
			s := z.groups[m.Group]
			if s.DX == 0 && s.DY == 0 {
				continue
			}
			goal := m.Home
			if (s.Index+i/300)%2 == 0 {
				goal.X += 128 * float64(s.DX)
				goal.Y += 128 * float64(s.DY)
			}
			if m.Distance(goal) > 2 {
				t.Fatalf("patrol %s missed by %.2f", m.Key, m.Distance(goal))
			}
		}
	}
}
