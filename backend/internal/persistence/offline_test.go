package persistence

import (
	"broarena/internal/auth"
	"broarena/internal/world"
	"context"
	"testing"
	"time"
)

func TestOfflineRestartDeathAndReset(t *testing.T) {
	maps, err := world.Load("../../../public/maps", "../../zones.json")
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	check(err)
	path := t.TempDir() + "/offline.sqlite"
	pos := world.Position{Map: "common-hall", HP: 1, X: 120, Y: 136, Facing: 1}
	s, err := Open(path, pos)
	check(err)
	defer func() { s.Close() }()
	register := func(name string) int64 {
		u, err := s.Register(name, []byte{1}, []byte{2}, auth.Digest(auth.Secret()), time.Now().Unix()+60)
		check(err)
		check(s.Nickname(u.ID, name))
		return u.ID
	}
	a, b, c := register("Alpha"), register("Bravo"), register("Charlie")
	e := world.New(maps, s)
	_, err = s.db.Exec("UPDATE characters SET tutorial_done=1 WHERE id=?", a)
	check(err)
	client, err := e.Join(a, "Alpha")
	check(err)
	e.Leave(client)
	first, _, err := s.Load(a)
	check(err)
	if first.SleepUntil <= time.Now().UnixMilli() {
		t.Fatal("disconnect not durable")
	}
	shutdown := func() { ctx, cancel := context.WithCancel(t.Context()); cancel(); check(e.Run(ctx)) }
	shutdown()
	check(s.Close())
	s, err = Open(path, pos)
	check(err)
	_, err = s.db.Exec("UPDATE characters SET sleep_until=? WHERE id=?", time.Now().UnixMilli()-1, c)
	check(err)
	_, err = s.db.Exec("UPDATE characters SET x=110,hp=100 WHERE id=?", b)
	check(err)
	e = world.New(maps, s)
	defer shutdown()
	check(e.RestoreOffline())
	if p, ok, asleep := e.Status(a); !ok || !asleep || p.SleepUntil != first.SleepUntil || e.Online() != 0 {
		t.Fatal("lost sleep", p)
	}
	if _, ok, _ := e.Status(c); ok {
		t.Fatal("expired body restored")
	}
	awake, err := e.Join(a, "Alpha")
	check(err)
	e.Leave(awake)
	if p, _, _ := e.Status(a); p.SleepUntil != first.SleepUntil {
		t.Fatal("deadline extended")
	}
	killer, err := e.Join(b, "Bravo")
	check(err)
	killer.Inputs <- world.Input{Type: "attack", Seq: 1, AimX: 140, AimY: 136}
	deadline := time.Now().Add(3 * time.Second)
	for {
		p, _, err := s.Load(a)
		check(err)
		if p.HP == 0 && p.SleepUntil == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("death not saved", p)
		}
		time.Sleep(15 * time.Millisecond)
	}
	check(e.Reset(a))
	if _, ok, _ := e.Status(a); ok {
		t.Fatal("ghost")
	}
	graves, err := s.Graves(killer.Key, pos)
	check(err)
	if len(graves) != 1 {
		t.Fatal("grave count", len(graves))
	}
	if e.Reset(a) == nil {
		t.Fatal("duplicate death")
	}
	revived, _, err := s.Load(a)
	check(err)
	if revived.HP != 100 || revived.SleepUntil != 0 {
		t.Fatal(revived)
	}
}
