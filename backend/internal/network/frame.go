package network

import (
	"broarena/internal/world"
	"encoding/json"
	"strconv"
	"sync"
	"time"
)

// Share a single encoding per snapshot. Cache only immutable frames from the
// current interval; slow consumers cannot retain an unbounded history.
type frameCache struct {
	mu     sync.Mutex
	until  time.Time
	frames map[*world.Snapshot]func() ([]byte, error)
}

func (c *frameCache) encode(f *world.Snapshot, id int64) ([]byte, error) {
	c.mu.Lock()
	if time.Now().After(c.until) || len(c.frames) >= 2048 {
		c.until = time.Now().Add(100 * time.Millisecond)
		c.frames = make(map[*world.Snapshot]func() ([]byte, error))
	}
	fn := c.frames[f]
	if fn == nil {
		fn = sync.OnceValues(func() ([]byte, error) { return json.Marshal(f) })
		c.frames[f] = fn
	}
	c.mu.Unlock()
	data, e := fn()
	if e != nil {
		return nil, e
	}
	out := make([]byte, 0, len(data)+32)
	out = append(out, `{"self":`...)
	out = strconv.AppendInt(out, id, 10)
	out = append(out, ',')
	return append(out, data[1:]...), nil
}
