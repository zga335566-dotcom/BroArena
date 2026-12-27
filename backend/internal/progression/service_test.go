package progression

import (
	"broarena/internal/progression/catalog"
	"encoding/json"
	"slices"
	"sync"
	"testing"
)

func seed() State { return State{Level: 12, Points: 11, Version: "1", Learned: []string{"core"}} }
func learn(t *testing.T, st State, ids ...string) Build {
	t.Helper()
	var b Build
	for _, id := range ids {
		var err error
		b, err = Game.Change(st, "learn", id)
		if err != nil {
			t.Fatal(id, err)
		}
		st = b.State
	}
	return b
}
func TestBranches(t *testing.T) {
	st := seed()
	b := learn(t, st, "up1", "might", "training", "focus", "mind", "flame", "down1")
	if b.Points != 3 || b.Fire != .5 || b.Stats["damage"] != 5 || b.Stats["damage_factor"] != 1.1 || b.Stats["health"] != 104 || b.Stats["defense"] != 1 {
		t.Fatal(b)
	}
	if _, err := Game.Change(b.State, "learn", "steel"); err == nil {
		t.Fatal("exclusion bypass")
	}
	next, err := Game.Change(b.State, "reset", "might")
	if err != nil || next.Points != 8 || next.Fire != 0 || next.Stats["damage"] != 1 || !slices.Equal(next.Learned, []string{"core", "up1", "mind", "down1"}) {
		t.Fatal(next, err)
	}
	if b.Learned[2] != "might" {
		t.Fatal("mutated input")
	}
	all, err := Game.Change(next.State, "reset-all", "")
	if err != nil || all.Points != 11 || len(all.Learned) != 1 || all.Stats["defense"] != 0 {
		t.Fatal(all, err)
	}
	if _, err = Game.Change(all.State, "reset-all", ""); err == nil {
		t.Fatal("double refund")
	}
}
func TestInvalidStateAndCosts(t *testing.T) {
	st := seed()
	for _, ids := range [][]string{{}, {"unknown"}, {"core", "up2"}, {"core", "up1", "up1"}, {"core", "smith"}} {
		x := st
		x.Learned = ids
		if _, err := Game.Restore(x); err == nil {
			t.Fatal(ids)
		}
	}
	for _, id := range []string{"unknown", "up2", "core", "smith"} {
		if _, err := Game.Change(st, "learn", id); err == nil {
			t.Fatal(id)
		}
	}
	st.Points = 0
	if _, err := Game.Change(st, "learn", "up1"); err == nil {
		t.Fatal("free node")
	}
	st = seed()
	st.Level = 7
	st.Points = 6
	b := learn(t, st, "up1", "might", "training", "focus", "mind")
	if _, err := Game.Change(b.State, "learn", "flame"); err == nil {
		t.Fatal("early")
	}
	st = seed()
	st.Achievements = []string{"smith_done"}
	b = learn(t, st, "smith")
	if !b.Has("forge_sword") || b.Profession != 3 || b.Points != 11 {
		t.Fatal(b)
	}
	b, err := Game.Change(b.State, "reset", "smith")
	if err != nil || len(b.Unlocks) != 0 || b.Profession != 4 {
		t.Fatal(b, err)
	}
}
func TestCatalogFailures(t *testing.T) {
	for _, change := range []func(*catalog.Catalog){
		func(c *catalog.Catalog) { c.Nodes[1].Requirements.RequiredNodes = []string{"up2"} },
		func(c *catalog.Catalog) { c.Nodes[1].Effects[0].Stat = "invalid" },
		func(c *catalog.Catalog) {
			c.Nodes[1].ExclusionGroups = []string{"g"}
			c.Nodes[2].ExclusionGroups = []string{"g"}
		},
	} {
		var c catalog.Catalog
		if err := json.Unmarshal(tree, &c); err != nil {
			t.Fatal(err)
		}
		change(&c)
		data, _ := json.Marshal(c)
		if _, err := New(data, caps); err == nil {
			t.Fatal("invalid catalog accepted")
		}
	}
}
func TestConcurrentBuilds(t *testing.T) {
	var wg sync.WaitGroup
	for range 32 {
		wg.Go(func() {
			b, err := Game.Change(seed(), "learn", "agility")
			if err == nil || len(b.Learned) != 0 {
				t.Error("missing parent")
			}
			b, err = Game.Change(seed(), "learn", "up1")
			if err != nil || b.Points != 10 {
				t.Error(err)
			}
		})
	}
	wg.Wait()
}
