package world

import "math"

// Current returns the latest simulated position rather than a stale checkpoint.
func (e *Engine) Current(id int64) (Position, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if c := e.active[id]; c != nil {
		z := e.zones[c.Key]
		z.mu.Lock()
		defer z.mu.Unlock()
		return e.zones[c.Key].Players[id].Position, true
	}
	if p, ok := e.pending[id]; ok {
		return p, true
	}
	p, ok := e.flushing[id]
	return p, ok
}
func (e *Engine) NearStash(id int64) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	c := e.active[id]
	if c == nil || c.Key.Map != "dense-forest" {
		return false
	}
	z := e.zones[c.Key]
	z.mu.Lock()
	defer z.mu.Unlock()
	p := z.Players[id]
	if p.HP <= 0 {
		return false
	}
	for _, o := range z.Terrain.Objects {
		if o.Type == "chest" && math.Hypot(p.X-float64(o.X*16+8), p.Y-float64(o.Y*16+8)) <= 56 {
			return true
		}
	}
	return false
}
