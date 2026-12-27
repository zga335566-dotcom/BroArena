package world

import (
	"broarena/internal/raid"
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"
)

type Storage interface {
	Zone(Key) ([]byte, error)
	SaveZone(Key, []byte) error
	Pickup(int64, Key, Object, []byte) error
	Travel(int64, Key, Position, []byte) error
	Equipped(int64) (string, error)
	Load(int64) (Position, int64, error)
	Save(map[int64]Position) error
}
type Client struct {
	ID     int64
	Key    Key
	Inputs chan Input
	Frames chan *Snapshot
	Done   chan struct{}
}
type Engine struct {
	sleepers                                    map[int64]*sleeper
	saveMu                                      sync.Mutex
	workers                                     sync.WaitGroup
	SaveNS, Overruns                            atomic.Int64
	updates                                     [64]sync.Mutex
	recent                                      map[int64]combatant
	Maps                                        Catalog
	db                                          Storage
	mu                                          sync.Mutex
	zones                                       map[Key]*Zone
	active                                      map[int64]*Client
	pending                                     map[int64]Position
	flushing                                    map[int64]Position
	closed                                      bool
	Drops, Ticks, StepNS, PublishNS, SaveErrors atomic.Int64
}

func New(maps Catalog, db Storage) *Engine {
	return &Engine{sleepers: map[int64]*sleeper{}, Maps: maps, db: db, recent: map[int64]combatant{}, zones: map[Key]*Zone{}, active: map[int64]*Client{}, pending: map[int64]Position{}}
}
func (e *Engine) count() int  { return len(e.active) }
func (e *Engine) Online() int { e.mu.Lock(); defer e.mu.Unlock(); return e.count() }

// Join never accepts a destination or party ID from the network.
func (e *Engine) Join(id int64, nick string) (*Client, error) {
	return e.join(id, nick, false)
}
func (e *Engine) join(id int64, nick string, restore bool) (*Client, error) {
	if id <= 0 {
		return nil, ErrDenied
	}
	gate := &e.updates[id%64]
	gate.Lock()
	defer gate.Unlock()
	weapon, err := e.db.Equipped(id)
	if err != nil {
		return nil, err
	}
	gear, err := e.gear(id)
	if err != nil {
		return nil, err
	}
	p, party, err := e.db.Load(id)
	if err != nil {
		return nil, err
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.closed || !restore && e.active[id] == nil && e.count() >= 2048 {
		return nil, ErrDenied
	}
	now := time.Now().UnixMilli()
	if restore && (e.active[id] != nil || e.sleepers[id] != nil) {
		return nil, nil
	}
	if old := e.active[id]; old != nil {
		z := e.zones[old.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		close(old.Done)
		return e.attach(z, z.Players[id], nick), nil
	}
	if s := e.sleepers[id]; s != nil {
		z := s.z
		z.mu.Lock()
		if s.p.SleepUntil > time.Now().UnixMilli() && s.p.HP > 0 && z.Players[id] == s.p {
			defer z.mu.Unlock()
			return e.attach(z, s.p, nick), nil
		}
		e.finishSleep(s)
		z.mu.Unlock()
	}
	if saved, ok := e.pending[id]; ok && saved.Map == p.Map {
		p = saved
	} else if last, ok := e.flushing[id]; ok && last.Map == p.Map {
		p = last
	}
	if restore && (p.SleepUntil <= now || p.HP <= 0) {
		return nil, nil
	}
	if !restore {
		p.SleepUntil = 0
	}
	m := e.Maps[p.Map]
	if m == nil {
		return nil, ErrDenied
	}
	key, err := Resolve(p.Map, m.Mode, id, party)
	if err != nil {
		return nil, err
	}
	z := e.zones[key]
	if z == nil {
		z = &Zone{Key: key, Terrain: m, Players: map[int64]*Player{}}
		e.zones[key] = z
		if p.Map == "thunderfang" {
			z.raid = raid.New(time.Now().UnixMilli())
		} else {
			z.populate(time.Now().UnixMilli())
			if z.persistent() {
				state, err := e.db.Zone(key)
				if err == nil {
					err = z.restore(state)
					if err == nil {
						z.stockOre()
					}
				}
				if err != nil {
					delete(e.zones, key)
					return nil, err
				}
			}
		}
		z.runtime = newRuntime()
		e.workers.Go(func() { e.simulateZone(z) })
		e.workers.Go(func() { e.saveEvents(z) })
	}
	z.mu.Lock()
	defer z.mu.Unlock()
	z.expire = 0
	z.Players[id] = &Player{ID: id, Nick: nick, Position: p, Weapon: weapon, gear: gear, combatant: e.recent[id]}
	z.Players[id].HP = min(p.HP, z.Players[id].maxHealth())
	delete(e.recent, id)
	actor := z.Players[id]
	actor.buried = p.HP <= 0
	if restore {
		actor.Sleeping = true
		actor.sleepSafe = z.protected(point{X: p.X, Y: p.Y})
		e.sleepers[id] = &sleeper{z, actor}
		return nil, nil
	}
	return e.attach(z, actor, nick), nil
}
func (e *Engine) drop(c *Client) {
	if e.active[c.ID] != c {
		return
	}
	z := e.zones[c.Key]
	e.pending[c.ID] = z.Players[c.ID].Position
	{
		b := z.Players[c.ID].combatant
		b.casting = nil
		b.until = time.Now().UnixMilli() + 30000
		e.recent[c.ID] = b
	}
	delete(z.clients, c.ID)
	delete(z.Players, c.ID)
	delete(e.active, c.ID)
	close(c.Done)
	z.scheduleRetirement()
}
func (z *Zone) scheduleRetirement() {
	if len(z.Players) == 0 && z.raid != nil {
		z.expire = max(z.raid.Ends, time.Now().UnixMilli()+5000)
	} else if len(z.Players) == 0 && z.persistent() {
		z.expire = time.Now().UnixMilli() + 10000
	} else if len(z.Players) == 0 {
		z.expire = time.Now().UnixMilli()
	}
}
func (e *Engine) Leave(c *Client) {
	gate := &e.updates[c.ID%64]
	gate.Lock()
	defer gate.Unlock()
	e.mu.Lock()
	pos, save := e.leaveLocked(c)
	if !save {
		e.mu.Unlock()
		return
	}
	// Order this write after older checkpoints without holding the registry
	// during disk I/O. The character gate remains locked through the write.
	e.saveMu.Lock()
	e.mu.Unlock()
	err := e.db.Save(map[int64]Position{c.ID: pos})
	e.saveMu.Unlock()
	if err != nil {
		e.SaveErrors.Add(1)
		slog.Error("sleep checkpoint failed", "id", c.ID)
	}
}

func (e *Engine) leaveLocked(c *Client) (Position, bool) {
	if e.active[c.ID] != c {
		return Position{}, false
	}
	z := e.zones[c.Key]
	z.mu.Lock()
	p := z.Players[c.ID]
	if p.HP <= 0 {
		e.drop(c)
		z.mu.Unlock()
		return Position{}, false
	}
	delete(z.clients, c.ID)
	delete(e.active, c.ID)
	close(c.Done)
	p.stopInput()
	p.SleepUntil, p.sleepSafe = z.deadline(p, time.Now().UnixMilli())
	p.Sleeping = true
	e.sleepers[c.ID] = &sleeper{z, p}
	pos := p.Position
	z.mu.Unlock()
	return pos, true
}

// Lock order: registry -> zone writer -> zone simulation. Ticks and network
// publication never acquire the registry or writer. Workers never need e.mu.
type runtime struct {
	mu, writer  sync.Mutex
	clients     map[int64]*Client
	dead        map[int64]Position
	stop, dirty chan struct{}
	retired     bool
	cost        int64
}

func newRuntime() *runtime {
	return &runtime{clients: map[int64]*Client{}, dead: map[int64]Position{}, stop: make(chan struct{}), dirty: make(chan struct{}, 1)}
}
func (e *Engine) retire(z *Zone) {
	if z.retired {
		return
	}
	z.retired = true
	close(z.stop)
	delete(e.zones, z.Key)
}
func (e *Engine) simulateZone(z *Zone) {
	tick := time.NewTicker(Step)
	defer tick.Stop()
	send := time.NewTicker(time.Second / 20)
	defer send.Stop()
	for {
		select {
		case <-z.stop:
			return
		case <-tick.C:
			start := time.Now()
			z.mu.Lock()
			if z.retired {
				z.mu.Unlock()
				return
			}
			if z.expire == 0 || time.Now().UnixMilli() < z.expire {
				now := time.Now()
				z.removeExpired(now.UnixMilli())
				for id, c := range z.clients {
					p := z.Players[id]
					for n := len(c.Inputs); n > 0; n-- {
						if !z.command(p, <-c.Inputs, now) {
							e.Drops.Add(1)
						}
					}
				}
				z.Advance(now)
				if _, ok := e.db.(Events); ok {
					if z.Key.Map != "thunderfang" && z.Key.Map != "test-arena" {
						for id, p := range z.Players {
							if p.HP <= 0 && !p.buried {
								z.dead[id] = p.Position
								p.buried = true
							}
						}
					}
					if len(z.dead) > 0 || z.encounter != nil && len(z.xp) > 0 {
						select {
						case z.dirty <- struct{}{}:
						default:
						}
					}
				}
				z.cost = time.Since(start).Nanoseconds()
				e.StepNS.Store(z.cost)
				e.Ticks.Add(1)
				if z.cost > int64(Step) {
					e.Overruns.Add(1)
				}
			}
			z.mu.Unlock()
		case <-send.C:
			z.mu.Lock()
			if z.retired {
				z.mu.Unlock()
				return
			}
			start := time.Now()
			z.views(start, func(id int64, frame *Snapshot) {
				c := z.clients[id]
				select {
				case <-c.Frames:
					e.Drops.Add(1)
				default:
				}
				c.Frames <- frame
			})
			e.PublishNS.Store(time.Since(start).Nanoseconds())
			z.mu.Unlock()
		}
	}
}

// Commit pending events before inventory, travel and reset transactions.
// The caller holds writer and mu. Simulation may continue while SQLite writes.
func (e *Engine) persist(z *Zone, periodic bool) error {
	if z.retired {
		return nil
	}
	if !periodic && len(z.dead) == 0 && (z.encounter == nil || len(z.xp) == 0) {
		return nil
	}
	db, events := e.db.(Events)
	var xp map[int64]int
	if z.encounter != nil && events {
		xp = z.xp
		z.xp = nil
	}
	dead := z.dead
	z.dead = map[int64]Position{}
	var state *checkpoint
	if z.persistent() && (periodic || len(xp) > 0) {
		state = z.freeze()
	}
	if state == nil && len(xp) == 0 && len(dead) == 0 {
		return nil
	}
	z.mu.Unlock()
	start := time.Now()
	var b []byte
	var err error
	if state != nil {
		b, err = json.Marshal(state)
	}
	if err == nil {
		if len(xp) > 0 {
			err = db.Reward(z.Key, b, xp)
		} else if state != nil {
			err = e.db.SaveZone(z.Key, b)
		}
	}
	rewarded := err == nil
	if events && err == nil {
		for id, p := range dead {
			if err = db.Death(id, z.Key, p); err != nil {
				break
			}
			delete(dead, id)
		}
	}
	e.SaveNS.Store(time.Since(start).Nanoseconds())
	z.mu.Lock()
	if rewarded {
		for id := range xp {
			if p := z.Players[id]; p != nil {
				p.Rewards++
			}
		}
	} else if len(xp) > 0 {
		if z.xp == nil {
			z.xp = map[int64]int{}
		}
		for id, n := range xp {
			z.xp[id] += n
		}
	}
	for id, p := range dead {
		z.dead[id] = p
	}
	if err != nil {
		e.SaveErrors.Add(1)
	}
	return err
}
func (e *Engine) saveEvents(z *Zone) {
	for {
		select {
		case <-z.stop:
			return
		case <-z.dirty:
			z.writer.Lock()
			z.mu.Lock()
			err := e.persist(z, false)
			z.mu.Unlock()
			z.writer.Unlock()
			if err != nil {
				slog.Error("zone events save failed", "map", z.Key.Map)
				time.Sleep(250 * time.Millisecond)
			}
		}
	}
}
func (e *Engine) flush() error {
	e.mu.Lock()
	e.collectSleepers(time.Now().UnixMilli())
	zones := make([]*Zone, 0, len(e.zones))
	for _, z := range e.zones {
		zones = append(zones, z)
	}
	e.mu.Unlock()
	var result error
	for _, z := range zones {
		z.writer.Lock()
		z.mu.Lock()
		err := e.persist(z, true)
		expiry := z.expire
		z.mu.Unlock()
		z.writer.Unlock()
		if err != nil {
			result = err
			continue
		}
		if expiry != 0 && time.Now().UnixMilli() >= expiry {
			e.mu.Lock()
			z.writer.Lock()
			z.mu.Lock()
			if !z.retired && z.expire == expiry && len(z.Players) == 0 {
				if err = e.persist(z, true); err == nil {
					e.retire(z)
				} else {
					result = err
				}
			}
			z.mu.Unlock()
			z.writer.Unlock()
			e.mu.Unlock()
		}
	}
	e.mu.Lock()
	for id, b := range e.recent {
		if time.Now().UnixMilli() >= b.until {
			delete(e.recent, id)
		}
	}
	for _, z := range e.zones {
		z.mu.Lock()
		for id, p := range z.Players {
			pos := p.Position
			if !p.Sleeping && p.HP > 0 {
				pos.SleepUntil, _ = z.deadline(p, time.Now().UnixMilli())
			}
			e.pending[id] = pos
		}
		z.mu.Unlock()
	}
	batch := e.pending
	e.flushing = batch
	e.pending = map[int64]Position{}
	if len(batch) > 0 {
		e.saveMu.Lock()
	}
	e.mu.Unlock()
	if len(batch) == 0 {
		return result
	}
	err := e.db.Save(batch)
	e.saveMu.Unlock()
	e.mu.Lock()
	defer e.mu.Unlock()
	e.flushing = nil
	if err != nil {
		e.SaveErrors.Add(1)
		for id, p := range batch {
			if _, newer := e.pending[id]; !newer {
				e.pending[id] = p
			}
		}
		return err
	}
	return result
}
func (e *Engine) Run(ctx context.Context) error {
	timer := time.NewTicker(2 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			e.mu.Lock()
			e.closed = true
			for _, c := range e.active {
				e.leaveLocked(c)
			}
			for _, z := range e.zones {
				z.mu.Lock()
				z.expire = 1
				z.mu.Unlock()
			}
			e.mu.Unlock()
			err := e.flush()
			e.mu.Lock()
			for _, z := range e.zones {
				z.mu.Lock()
				e.retire(z)
				z.mu.Unlock()
			}
			e.mu.Unlock()
			e.workers.Wait()
			return err
		case <-timer.C:
			if e.flush() != nil {
				slog.Error("checkpoint failed")
			}
		}
	}
}
