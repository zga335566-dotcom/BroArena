package world

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

type checkpoint struct {
	Sequence  int64
	Mobs      map[string]*monster
	Groups    map[string]*spawn
	Resources map[string]*Resource
	Objects   map[string]Object
	Chest     bool
	Armor     bool
}

func (k Key) String() string { return fmt.Sprintf("%s/%s/%d", k.Map, k.Mode, k.Owner) }
func (z *Zone) persistent() bool {
	return z.groveEnabled() || z.Key.Map == "first-hall" || z.Key.Map == "training-arena"
}
func (z *Zone) groveEnabled() bool { return z.Key.Map == "dense-forest" }
func (z *Zone) checkpoint() ([]byte, error) {
	return json.Marshal(z.freeze())
}
func cloneValues[T any](src map[string]*T) map[string]*T {
	dst := make(map[string]*T, len(src))
	for k, v := range src {
		copy := *v
		dst[k] = &copy
	}
	return dst
}

// Detach every mutable entry before background encoding and disk I/O.
func (z *Zone) freeze() *checkpoint {
	s := checkpoint{Sequence: z.sequence, Mobs: z.mobs, Groups: z.groups, Objects: map[string]Object{}, Chest: z.chest, Armor: z.armor}
	if z.grove != nil {
		s.Resources = cloneValues(z.grove.changed)
	}
	for k, o := range z.Objects {
		if o.Category == "pickup" || strings.HasPrefix(k, "gone:") {
			s.Objects[k] = o
		}
	}
	s.Mobs = cloneValues(z.mobs)
	s.Groups = cloneValues(z.groups)
	return &s
}
func (z *Zone) restore(data []byte) error {
	if len(data) == 0 {
		return nil
	}
	var s checkpoint
	if e := json.Unmarshal(data, &s); e != nil {
		return e
	}
	if s.Mobs == nil || s.Groups == nil || s.Objects == nil {
		return ErrDenied
	}
	z.sequence = s.Sequence
	z.mobs = s.Mobs
	z.groups = s.Groups
	z.Objects = s.Objects
	z.chest = s.Chest
	z.armor = s.Armor
	for _, m := range z.mobs {
		m.Windup = 0
		m.Focus = 0
		z.showMob(m, m.Point)
	}
	if z.grove != nil {
		g := z.grove
		g.reserved = g.baseReserved
		for k := range s.Resources {
			if prev := g.nodes[k]; prev != nil {
				prev.cells(func(t tile) { delete(g.solid, t) })
			}
		}
		for k, r := range s.Resources {
			g.nodes[k] = r
			g.changed[k] = r
			z.Objects[k] = r.Object
			if r.HP > 0 {
				r.cells(func(t tile) { g.solid[t] = r })
			}
		}
		z.fillForest()
		z.regrow(time.Now().UnixMilli())
	}
	return nil
}
