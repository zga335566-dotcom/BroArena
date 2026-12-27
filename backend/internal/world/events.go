package world

import "time"

type Events interface {
	Reward(Key, []byte, map[int64]int) error
	Death(int64, Key, Position) error
	Reset(int64, Position) error
}

func (e *Engine) Reset(id int64) error {
	gate := &e.updates[id%64]
	gate.Lock()
	defer gate.Unlock()
	e.mu.Lock()
	defer e.mu.Unlock()
	if _, busy := e.flushing[id]; busy {
		return ErrDenied
	}
	db, ok := e.db.(Events)
	if !ok {
		return ErrDenied
	}
	e.collectSleepers(time.Now().UnixMilli())
	if e.sleepers[id] != nil {
		return ErrDenied
	}
	c := e.active[id]
	for k, z := range e.zones {
		if (c != nil && c.Key == k) || (k.Mode == Solo && k.Owner == id) || (c == nil && e.pending[id].Map == k.Map) {
			z.writer.Lock()
			defer z.writer.Unlock()
			z.mu.Lock()
			defer z.mu.Unlock()
			if err := e.persist(z, false); err != nil {
				return err
			}
		}
	}
	p, _, err := e.db.Load(id)
	if err != nil {
		return err
	}
	if c != nil {
		p = e.zones[c.Key].Players[id].Position
	}
	if p.HP > 0 || p.Map == "thunderfang" || p.Map == "test-arena" {
		return ErrDenied
	}
	m := e.Maps["common-hall"]
	if m == nil {
		return ErrDenied
	}
	x, y, err := m.Spawn()
	if err != nil {
		return err
	}
	if err = db.Reset(id, Position{Map: "common-hall", X: x, Y: y, HP: 100, Facing: 1}); err != nil {
		return err
	}
	if c != nil {
		e.drop(c)
	}
	delete(e.recent, id)
	delete(e.pending, id)
	for k, z := range e.zones {
		if k.Mode == "solo" && k.Owner == id && len(z.Players) == 0 {
			e.retire(z)
		}
	}
	return nil
}
func (e *Engine) Instance(id int64) (Key, Position, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if c := e.active[id]; c != nil {
		z := e.zones[c.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		return c.Key, e.zones[c.Key].Players[id].Position, true
	}
	return Key{}, Position{}, false
}
