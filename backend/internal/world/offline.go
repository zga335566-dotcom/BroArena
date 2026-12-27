package world

import "time"

const (
	safeSleep   = 30 * time.Second
	unsafeSleep = 10 * time.Minute
)

// Registry entries point to the actual simulated player, never a second body.
// Lock order is engine.mu then zone.mu. The simulation can remove an expired
// body before the next registry sweep without taking the engine lock.
type sleeper struct {
	z *Zone
	p *Player
}

func (p *Player) stopInput() {
	p.dx, p.dy = 0, 0
	p.last = time.Time{}
	p.casting = nil
	p.Ack, p.MoveSeq, p.MoveTick = 0, 0, 0
}

func (e *Engine) attach(z *Zone, p *Player, nick string) *Client {
	delete(e.sleepers, p.ID)
	delete(e.pending, p.ID)
	p.stopInput()
	p.Sleeping = false
	p.Nick = nick
	c := &Client{p.ID, z.Key, make(chan Input, 8), make(chan *Snapshot, 1), make(chan struct{})}
	e.active[p.ID] = c
	z.clients[p.ID] = c
	return c
}

// Reopening a socket does not buy another full window. Changing from
// protected to hostile terrain must not carry a short protected timeout.
func (z *Zone) deadline(p *Player, now int64) (int64, bool) {
	safe := z.protected(point{X: p.X, Y: p.Y})
	if p.SleepUntil > now && p.sleepSafe == safe {
		return p.SleepUntil, safe
	}
	if safe {
		return now + safeSleep.Milliseconds(), true
	}
	return now + unsafeSleep.Milliseconds(), false
}

func (z *Zone) removeExpired(now int64) {
	for id, p := range z.Players {
		if p.Sleeping && now >= p.SleepUntil {
			delete(z.Players, id)
		}
	}
}

func (e *Engine) finishSleep(s *sleeper) {
	z, p := s.z, s.p
	delete(e.sleepers, p.ID)
	delete(z.Players, p.ID)
	p.SleepUntil = 0
	e.pending[p.ID] = p.Position
	z.scheduleRetirement()
}

func (e *Engine) collectSleepers(now int64) {
	for _, s := range e.sleepers {
		s.z.mu.Lock()
		if s.p.SleepUntil <= now || s.p.HP <= 0 {
			e.finishSleep(s)
		}
		s.z.mu.Unlock()
	}
}

func (e *Engine) Sleeping() int { e.mu.Lock(); defer e.mu.Unlock(); return len(e.sleepers) }

// Restore before accepting sockets. Active checkpoints carry a fallback
// deadline in case the process was killed without a graceful shutdown.
func (e *Engine) RestoreOffline() error {
	db, ok := e.db.(interface {
		Sleepers(int64) (map[int64]string, error)
	})
	if !ok {
		return nil
	}
	ids, err := db.Sleepers(time.Now().UnixMilli())
	if err != nil {
		return err
	}
	for id, nick := range ids {
		if _, err = e.join(id, nick, true); err != nil {
			return err
		}
	}
	return nil
}

func (e *Engine) Status(id int64) (Position, bool, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if s := e.sleepers[id]; s != nil {
		s.z.mu.Lock()
		defer s.z.mu.Unlock()
		if s.p.HP <= 0 {
			return s.p.Position, true, false
		}
		if s.p.SleepUntil > time.Now().UnixMilli() {
			return s.p.Position, true, true
		}
	}
	if c := e.active[id]; c != nil {
		z := e.zones[c.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		return z.Players[id].Position, true, false
	}
	return Position{}, false, false
}
