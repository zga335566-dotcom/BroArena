package world

import (
	"broarena/internal/raid"
	"context"
	"sync"
	"testing"
	"time"
)

func TestSleepLifecycle(t *testing.T) {
	maps, err := Load("../../../public/maps", "../../zones.json")
	if err != nil {
		t.Fatal(err)
	}
	disk := &slowDisk{entered: make(chan struct{}), release: make(chan struct{})}
	close(disk.release)
	disk.block.Do(func() {})
	e := New(maps, disk)
	defer func() {
		ctx, cancel := context.WithCancel(t.Context())
		cancel()
		if err := e.Run(ctx); err != nil {
			t.Error(err)
		}
	}()
	join := func() *Client {
		c, err := e.Join(1, "A")
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	a := join()
	z := e.zones[a.Key]
	z.mu.Lock()
	p := z.Players[1]
	p.dx = 1
	p.Ack = 123
	p.casting = &cast{at: 1 << 60}
	z.mu.Unlock()
	start := time.Now().UnixMilli()
	e.Leave(a)
	e.Leave(a)
	pos, present, asleep := e.Status(1)
	if !present || !asleep || pos.SleepUntil < start+600000 || pos.SleepUntil > time.Now().UnixMilli()+600000 || e.Online() != 0 {
		t.Fatal(pos)
	}
	z.mu.Lock()
	if z.expire != 0 || len(z.clients) != 0 || p.casting != nil || p.dx != 0 || z.command(p, Input{Type: "move", Seq: 200}, time.Now()) {
		t.Error("sleeping input or retirement")
	}
	p.HP = 56
	z.mu.Unlock()
	if err = e.flush(); err != nil {
		t.Fatal(err)
	}
	b := join()
	e.Leave(a)
	c := join()
	e.Leave(b)
	z.mu.Lock()
	if z.Players[1] != p || p.Sleeping || p.Ack != 0 || p.HP != 56 || len(z.Players) != 1 || z.clients[1] != c {
		t.Error("lost body on reconnect")
	}
	z.mu.Unlock()
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() { e.Leave(c) })
	}
	wg.Wait()
	z.mu.Lock()
	if p.SleepUntil != pos.SleepUntil {
		t.Error("deadline extended")
	}
	z.removeExpired(pos.SleepUntil - 1)
	if z.Players[1] != p {
		t.Error("early expiry")
	}
	z.removeExpired(pos.SleepUntil)
	if len(z.Players) != 0 {
		t.Error("late expiry")
	}
	z.mu.Unlock()
	e.mu.Lock()
	e.collectSleepers(pos.SleepUntil)
	e.mu.Unlock()
	if _, ok, _ := e.Status(1); ok || z.expire == 0 {
		t.Fatal("body retained")
	}
}

func TestOfflineCombatAndVisibility(t *testing.T) {
	now := int64(10000)
	z := &Zone{Key: Key{Map: "dense-forest"}, Terrain: &Map{}, Players: map[int64]*Player{}, encounter: &encounter{}, Objects: map[string]Object{}}
	p := &Player{ID: 1, Position: Position{HP: 100, X: 776, Y: 3208}, Sleeping: true}
	z.Players[1] = p
	p.SleepUntil, p.sleepSafe = z.deadline(p, now)
	if p.SleepUntil != now+30000 || !p.sleepSafe {
		t.Fatal("safe deadline")
	}
	p.effects.Add("burn", 9, now)
	p.effects.Add("poison", 5, now)
	p.hurt(12)
	z.simulate(now + 1000)
	if p.HP != 100 || len(z.targets(-1, point{X: p.X, Y: p.Y}, 40)) != 0 || len(z.targets(2, point{X: p.X, Y: p.Y}, 40)) != 0 {
		t.Fatal("safe sleeper damaged")
	}
	p.X, p.Y = 160, 160
	p.SleepUntil, p.sleepSafe = z.deadline(p, now)
	if p.sleepSafe || p.SleepUntil != now+600000 {
		t.Fatal("unsafe deadline")
	}
	q := &Player{ID: 2, Position: Position{X: 161, Y: 160, HP: 100}}
	z.Players[2] = q
	var n int
	z.views(time.UnixMilli(now), func(id int64, f *Snapshot) {
		n++
		if id != 2 || len(f.Players) != 2 || !f.Players[0].Sleeping {
			t.Fatal("wrong observer")
		}
	})
	if n != 1 {
		t.Fatal(n)
	}
	z.pierce(q, point{X: 120, Y: 160}, now)
	if p.HP >= 100 {
		t.Fatal("sleeping PvP")
	}
	p.Sleeping = false
	if len(z.targets(2, point{X: 160, Y: 160}, 40)) != 0 {
		t.Fatal("awake forest PvP")
	}
	p.Sleeping = true
	delete(z.Players, 2)
	z.mobs = map[string]*monster{}
	z.addMob("g", "goblin", "", point{X: 160, Y: 160}, 10, now)
	hp := p.HP
	z.simulate(now)
	z.simulate(now + 401)
	if p.HP >= hp || z.mobs["g"].Focus != 1 {
		t.Fatal("AI did not strike sleeper")
	}
}

func TestRaidOfflinePvP(t *testing.T) {
	z := &Zone{raid: raid.New(1000), Terrain: &Map{Width: 28, Height: 20}, Players: map[int64]*Player{}}
	for id := int64(1); id <= 3; id++ {
		z.Players[id] = &Player{ID: id, Weapon: "longsword", Position: Position{HP: 100, X: float64(40 + id*10), Y: 60}, Sleeping: id == 3}
	}
	if !z.command(z.Players[1], Input{Type: "pierce", AimX: 130, AimY: 60, Seq: 1}, time.UnixMilli(1100)) || z.Players[2].HP != 100 || z.Players[3].HP >= 100 {
		t.Fatal("incorrect raid targets")
	}
}
