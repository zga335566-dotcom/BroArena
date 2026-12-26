package persistence

import (
	"broarena/internal/auth"
	"broarena/internal/inventory"
	"broarena/internal/world"
	"testing"
	"time"
)

func TestAtomicMove(t *testing.T) {
	path := t.TempDir() + "/items.db"
	start := world.Position{Map: "first-hall", HP: 100}
	s, e := Open(path, start)
	if e != nil {
		t.Fatal(e)
	}
	u, e := s.Register("test", []byte{1}, []byte{2}, auth.Digest(auth.Secret()), time.Now().Unix()+60)
	if e != nil {
		t.Fatal(e)
	}
	if e = s.Move(u.ID, inventory.Move{UID: "item-1", To: "stash"}, false); e != inventory.Conflict {
		t.Fatal(e)
	}
	results := make(chan error, 2)
	for i := range 2 {
		go func() { results <- s.Move(u.ID, inventory.Move{UID: "item-1", To: "grid", Col: i}, false) }()
	}
	ok := 0
	for range 2 {
		if e := <-results; e == nil {
			ok++
		} else if e != inventory.Conflict {
			t.Fatal(e)
		}
	}
	if ok != 1 {
		t.Fatalf("%d commits", ok)
	}
	if e = s.Close(); e != nil {
		t.Fatal(e)
	}
	s, e = Open(path, start)
	if e != nil {
		t.Fatal(e)
	}
	defer s.Close()
	state, e := s.Character(u.ID, false)
	if e != nil {
		t.Fatal(e)
	}
	bag := state["inventory"].(map[string]any)
	if state["revision"] != int64(1) || bag["weapon1"] != nil || len(bag["grid"].([]any)) != 1 {
		t.Fatal(state)
	}
}
