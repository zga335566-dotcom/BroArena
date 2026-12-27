package persistence

import (
	"broarena/internal/auth"
	"broarena/internal/inventory"
	"broarena/internal/world"
	"testing"
	"time"
)

func TestGoLifecycle(t *testing.T) {
	path := t.TempDir() + "/db"
	p := world.Position{Map: "dense-forest", X: 328, Y: 2664, HP: 100, Facing: 1}
	k := world.Key{Map: p.Map, Mode: world.Open}
	s, e := Open(path, p)
	check := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	check(e)
	u, e := s.Register("tester", []byte{1}, []byte{2}, auth.Digest(auth.Secret()), time.Now().Unix()+60)
	check(e)
	check(s.Nickname(u.ID, "Tester"))
	c := inventory.Command{Kind: "layout", Value: "weapon1", Moves: []inventory.Move{{UID: "item-1", To: "stash"}}}
	if s.Command(u.ID, c, p, false) == nil {
		t.Fatal("remote stash")
	}
	check(s.Command(u.ID, c, p, true))
	if s.Command(u.ID, c, p, true) == nil {
		t.Fatal("replayed command")
	}
	check(s.Pickup(u.ID, k, world.Object{Kind: "wood", Count: 15}, nil))
	check(s.Pickup(u.ID, k, world.Object{Kind: "ore", Count: 2}, nil))
	check(s.Command(u.ID, inventory.Command{Kind: "craft", Value: "longsword", Revision: 3}, p, false))
	check(s.Reward(k, nil, map[int64]int{u.ID: 25}))
	check(s.Command(u.ID, inventory.Command{Kind: "skill", Value: "up1", Revision: 4}, p, false))
	check(s.Close())
	s, e = Open(path, p)
	check(e)
	defer s.Close()
	g, e := s.Gear(u.ID)
	check(e)
	if g.BonusDamage != 1 {
		t.Fatal("lost skill")
	}
	var uid string
	check(s.db.QueryRow("select 'item-'||id from items where weapon='longsword'").Scan(&uid))
	check(s.Death(u.ID, k, p))
	check(s.Reset(u.ID, p))
	graves, e := s.Graves(k, p)
	check(e)
	if len(graves) != 1 {
		t.Fatal(graves)
	}
	far := p
	far.X += 200
	if _, e = s.Take(u.ID, k, far, "1", uid); e == nil {
		t.Fatal("remote grave")
	}
	item, e := s.Take(u.ID, k, p, "1", uid)
	check(e)
	if !item.Crafted || item.Damage < 3 {
		t.Fatal("lost craft")
	}
	if _, e = s.Take(u.ID, k, p, "1", uid); e == nil {
		t.Fatal("double take")
	}
	var count int
	check(s.db.QueryRow("select count(*) from items where slot like 'stash:%'").Scan(&count))
	if count != 1 {
		t.Fatal("lost stash")
	}
}
