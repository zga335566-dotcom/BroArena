// Package world owns zone identity, movement and visibility. Only the server
// supplies a character's map and party membership.
package world

import (
	"broarena/internal/raid"
	"encoding/json"
	"errors"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

type Mode string

const (
	Solo  Mode = "solo"
	Party Mode = "party"
	Open  Mode = "open"
)

type Key struct {
	Map   string
	Mode  Mode
	Owner int64
}

var ErrDenied = errors.New("zone access denied")

func Resolve(name string, mode Mode, character, party int64) (Key, error) {
	k := Key{Map: name, Mode: mode}
	if character <= 0 || name == "" {
		return Key{}, ErrDenied
	}
	switch mode {
	case Solo:
		k.Owner = character
	case Party:
		if party <= 0 {
			return Key{}, ErrDenied
		}
		k.Owner = party
	case Open:
	default:
		return Key{}, ErrDenied
	}
	return k, nil
}

type Map struct {
	ID            string
	Width, Height int
	Tiles         []string
	Objects       []struct {
		ID   string
		Type string
		X, Y int
	}
	Mode Mode `json:"-"`
}
type Catalog map[string]*Map

func Load(dir, manifest string) (Catalog, error) {
	data, err := os.ReadFile(manifest)
	if err != nil {
		return nil, err
	}
	var modes map[string]Mode
	if json.Unmarshal(data, &modes) != nil || modes["first-hall"] != Solo {
		return nil, errors.New("invalid zone manifest or non-personal start")
	}
	valid := regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")
	c := Catalog{}
	for id, mode := range modes {
		if !valid.MatchString(id) || (mode != Solo && mode != Open && mode != Party) {
			return nil, errors.New("invalid zone definition")
		}
		b, e := os.ReadFile(filepath.Join(dir, id+".json"))
		if e != nil {
			return nil, e
		}
		m := &Map{Mode: mode}
		if json.Unmarshal(b, m) != nil || m.ID != id || m.Width < 8 || m.Height < 8 || len(m.Tiles) != m.Height {
			return nil, errors.New("invalid map " + id)
		}
		for _, row := range m.Tiles {
			if len(row) != m.Width {
				return nil, errors.New("invalid tiles " + id)
			}
		}
		x, y, err := m.Spawn()
		if err != nil || !m.walk(x, y) {
			return nil, errors.New("invalid player spawn " + id)
		}
		c[id] = m
	}
	return c, nil
}
func (m *Map) Spawn() (float64, float64, error) {
	for _, o := range m.Objects {
		if o.Type == "player" {
			return float64(o.X*16 + 8), float64(o.Y*16 + 8), nil
		}
	}
	return 0, 0, ErrDenied
}
func (m *Map) walk(x, y float64) bool {
	for _, a := range []float64{x - 5, x + 5} {
		for _, b := range []float64{y, y + 8} {
			if a < 0 || b < 0 || a >= float64(m.Width*16) || b >= float64(m.Height*16) || m.Tiles[int(b/16)][int(a/16)] == '#' {
				return false
			}
		}
	}
	return true
}

type Position struct {
	SleepUntil int64   `json:"-"`
	Map        string  `json:"map"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
	HP         int     `json:"hp"`
	Facing     int     `json:"facing"`
}
type Player struct {
	Sleeping          bool `json:"sleeping"`
	sleepSafe         bool
	MoveSeq           uint64 `json:"-"`
	MoveTick          uint64 `json:"-"`
	gear              Gear
	buried            bool
	haste, hasteReady int64
	Rewards           int64  `json:"rewards,omitempty"`
	Weapon            string `json:"weapon"`
	combatant
	ID   int64  `json:"id"`
	Nick string `json:"nick"`
	Position
	Ack    uint64 `json:"ack"`
	dx, dy float64
	last   time.Time
}
type Input struct {
	AimX float64 `json:"aimX,omitempty"`
	AimY float64 `json:"aimY,omitempty"`
	Type string  `json:"type"`
	Seq  uint64  `json:"seq"`
	DX   float64 `json:"dx"`
	DY   float64 `json:"dy"`
}

func (p *Player) Apply(i Input, now time.Time) bool {
	n := math.Hypot(i.DX, i.DY)
	if p.Sleeping || i.Type != "move" || i.Seq <= p.Ack || i.Seq > 1<<53-1 || math.IsNaN(n) || math.Abs(i.DX) > 1 || math.Abs(i.DY) > 1 || p.HP <= 0 {
		return false
	}
	p.dx, p.dy = i.DX/math.Max(1, n), i.DY/math.Max(1, n)
	p.Ack = i.Seq
	p.last = now
	return true
}

type Zone struct {
	*runtime
	*encounter
	Objects map[string]Object
	raid    *raid.Raid
	expire  int64
	Key     Key
	Terrain *Map
	Players map[int64]*Player
	Tick    uint64
}

const Step = time.Second / 30

func (z *Zone) Advance(now time.Time) {
	z.Tick++
	for _, p := range z.Players {
		if p.Sleeping {
			continue
		}
		if now.Sub(p.last) > 300*time.Millisecond || p.HP <= 0 || p.casting != nil || p.effects.Root > now.UnixMilli() {
			continue
		}
		if p.dx < 0 {
			p.Facing = -1
		} else if p.dx > 0 {
			p.Facing = 1
		}
		speed := 78.
		if p.gear.Boots {
			speed *= 1.02
			if now.UnixMilli() < p.haste {
				speed *= 1.1
			}
		}
		if p.effects.Slow > now.UnixMilli() {
			speed *= p.effects.Factor
		}
		x, y := p.X+p.dx*speed*Step.Seconds(), p.Y+p.dy*speed*Step.Seconds()
		if z.walk(x, p.Y) {
			p.X = x
		}
		if z.walk(p.X, y) {
			p.Y = y
		}
	}
	if z.raid != nil {
		z.raidStep(now.UnixMilli())
	} else if z.encounter != nil {
		z.simulate(now.UnixMilli())
	}
}

// Snapshot copies state before network encoding. Each zone has its own sequence.
type Snapshot struct {
	StepUS   int64       `json:"-"`
	Wave     int         `json:"wave,omitempty"`
	NextWave int64       `json:"nextWave,omitempty"`
	Cleared  bool        `json:"cleared,omitempty"`
	Chest    bool        `json:"chest,omitempty"`
	Armor    bool        `json:"armor,omitempty"`
	Objects  []Object    `json:"objects"`
	Raid     *raid.State `json:"raid,omitempty"`
	Type     string      `json:"type"`
	Tick     uint64      `json:"tick"`
	T        int64       `json:"t"`
	Mode     Mode        `json:"mode"`
	Players  []Player    `json:"players"`
}
