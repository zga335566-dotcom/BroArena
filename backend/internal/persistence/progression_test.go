package persistence

import (
	"broarena/internal/auth"
	"broarena/internal/inventory"
	"broarena/internal/world"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestConcurrentRespec(t *testing.T) {
	path := t.TempDir() + "/db"
	pos := world.Position{Map: "dense-forest", X: 328, Y: 2664, HP: 100}
	s, err := Open(path, pos)
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.Register("tester", []byte{1}, []byte{2}, auth.Digest(auth.Secret()), time.Now().Unix()+60)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Nickname(u.ID, "Tester"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.db.Exec(`UPDATE characters SET level=5,skill_points=4,quest='{"smith":"done"}'`); err != nil {
		t.Fatal(err)
	}
	race := func(rev int64, op, node string) {
		var successes atomic.Int32
		var wg sync.WaitGroup
		for range 16 {
			wg.Go(func() {
				if _, e := s.ChangeProgression(u.ID, rev, "1", op, node); e == nil {
					successes.Add(1)
				} else if e != inventory.Conflict {
					t.Error(e)
				}
			})
		}
		wg.Wait()
		if successes.Load() != 1 {
			t.Fatal(successes.Load())
		}
	}
	race(0, "learn", "up1")
	race(1, "learn", "up2")
	if _, err = s.ChangeProgression(u.ID, 2, "1", "learn", "up2"); err == nil {
		t.Fatal("duplicate")
	}
	race(2, "reset", "up1")
	race(3, "learn", "smith")
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path, pos)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	b, err := s.Progression(u.ID)
	if err != nil || !b.Has("forge_sword") || b.Points != 4 || b.Revision != 4 {
		t.Fatal(b, err)
	}
	k := world.Key{Map: pos.Map, Mode: world.Open}
	for _, o := range []world.Object{{Kind: "wood", Count: 20}, {Kind: "ore", Count: 4}} {
		if err = s.Pickup(u.ID, k, o, nil); err != nil {
			t.Fatal(err)
		}
	}
	c := inventory.Command{Kind: "craft", Value: "forge_sword", Revision: 6}
	if err = s.Command(u.ID, c, pos, false); err != nil {
		t.Fatal(err)
	}
	race(7, "reset-all", "")
	c.Revision = 8
	if err = s.Command(u.ID, c, pos, false); err == nil {
		t.Fatal("revoked recipe")
	}
	g, err := s.Gear(u.ID)
	if err != nil || g.SwordMastery || g.Reach != 0 || g.BonusDamage != 0 {
		t.Fatal(g, err)
	}
}

func TestUpgradeOldSkills(t *testing.T) {
	path := t.TempDir() + "/old.db"
	s, err := Open(path, world.Position{})
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.db.Exec(`ALTER TABLE characters DROP COLUMN tree_version;
 DELETE FROM migrations WHERE name='005_progression.sql';
 INSERT INTO accounts(id,login,salt,argon2id_v1) VALUES(1,'legacy',x'01',x'02');
 INSERT INTO characters(id,zone,x,y,hp,facing,level,skills,skill_points,revision) VALUES(1,'first-hall',120,136,100,1,4,'["core","up1","up2"]',1,17)`)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path, world.Position{})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	b, err := s.Progression(1)
	if err != nil || b.Revision != 17 || b.Points != 1 || b.Stats["reach"] != 8 || b.Stats["damage"] != 1 {
		t.Fatal(b, err)
	}
	if _, err = s.db.Exec(`UPDATE characters SET skills='["core","up999"]'`); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Gear(1); err == nil {
		t.Fatal("invalid skill accepted")
	}
}
