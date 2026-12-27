package network

import (
	"broarena/internal/combat"
	"broarena/internal/raid"
	"broarena/internal/world"
	"encoding/binary"
	"github.com/fxamacker/cbor/v2"
	"math"
	"slices"
)

const protocol = "broarena.v3"

// WebSocket preserves order. Always compare to the frame written by this
// connection, even when the engine coalesced several ticks for a slow peer.
type replication struct {
	previous *world.Snapshot
	fullAt   int64
}

func readInput(b []byte, i *world.Input) bool {
	if len(b) != 13 || b[0] < 1 || b[0] > 4 {
		return false
	}
	x, y := float64(math.Float32frombits(binary.LittleEndian.Uint32(b[5:]))), float64(math.Float32frombits(binary.LittleEndian.Uint32(b[9:])))
	if math.IsNaN(x+y) || math.IsInf(x+y, 0) {
		return false
	}
	i.Type = [...]string{"", "move", "attack", "pierce", "haste"}[b[0]]
	i.Seq = uint64(binary.LittleEndian.Uint32(b[1:]))
	if b[0] == 1 {
		i.DX = x
		i.DY = y
	} else {
		i.AimX = x
		i.AimY = y
	}
	return i.Seq != 0
}
func (s *replication) encode(f *world.Snapshot, id int64) ([]byte, error) {
	old := s.previous
	base := int64(-1)
	if old == nil || f.T >= s.fullAt || old.Tick >= f.Tick || old.Mode != f.Mode {
		old = &world.Snapshot{}
		s.fullAt = f.T + 3000
	} else {
		base = int64(old.Tick)
	}
	var changed [][]any
	var removed []int64
	var move, age uint64
	j := 0
	for _, p := range f.Players {
		if p.ID == id {
			move = p.MoveSeq
			age = f.Tick - p.MoveTick
		}
		for j < len(old.Players) && old.Players[j].ID < p.ID {
			removed = append(removed, old.Players[j].ID)
			j++
		}
		if j < len(old.Players) && old.Players[j].ID == p.ID {
			q := old.Players[j]
			j++
			if p.Nick == q.Nick && p.Weapon == q.Weapon && p.Map == q.Map && p.HP == q.HP && p.Rewards == q.Rewards && p.Sleeping == q.Sleeping {
				if p.X != q.X || p.Y != q.Y || p.Facing != q.Facing {
					changed = append(changed, []any{p.ID, float32(p.X), float32(p.Y), p.Facing})
				}
				continue
			}
		}
		changed = append(changed, []any{p.ID, float32(p.X), float32(p.Y), p.Facing, p.Nick, p.Weapon, p.Map, p.HP, p.Rewards, p.Sleeping})
	}
	for _, q := range old.Players[j:] {
		removed = append(removed, q.ID)
	}
	var objects []any
	var gone []string
	j = 0
	for _, o := range f.Objects {
		for j < len(old.Objects) && old.Objects[j].ID < o.ID {
			gone = append(gone, old.Objects[j].ID)
			j++
		}
		if j < len(old.Objects) && old.Objects[j].ID == o.ID {
			prev := old.Objects[j]
			j++
			if prev == o {
				continue
			}
			prev.X, prev.Y, prev.VX, prev.VY = o.X, o.Y, o.VX, o.VY
			if prev == o {
				objects = append(objects, []any{o.ID, float32(o.X), float32(o.Y), float32(o.VX), float32(o.VY)})
				continue
			}
		}
		objects = append(objects, o)
	}
	for _, o := range old.Objects[j:] {
		gone = append(gone, o.ID)
	}
	flags := 0
	if f.Cleared {
		flags |= 1
	}
	if f.Chest {
		flags |= 2
	}
	if f.Armor {
		flags |= 4
	}
	return cbor.Marshal([]any{base, f.Tick, f.T, id, f.Mode, move, age, flags, f.Wave, f.NextWave, changed, removed, objects, gone, raidDelta(f.Raid, old.Raid), f.StepUS})
}
func raidDelta(r, prev *raid.State) map[string]any {
	if r == nil {
		return nil
	}
	out := map[string]any{}
	if prev == nil || r.Boss != prev.Boss {
		out["boss"] = r.Boss
	}
	if prev == nil || r.Phase != prev.Phase || r.Impact != prev.Impact || r.Attack != prev.Attack || r.Ends != prev.Ends {
		out["phase"] = r.Phase
		out["impact"] = r.Impact
		out["attack"] = r.Attack
		out["ends"] = r.Ends
	}
	if prev == nil || !slices.Equal(r.Areas, prev.Areas) {
		out["zones"] = r.Areas
	}
	if prev == nil || !slices.Equal(r.Pools, prev.Pools) {
		out["pools"] = r.Pools
	}
	if prev == nil || !slices.EqualFunc(r.Shots, prev.Shots, func(a, b combat.Shot) bool {
		return a.ID == b.ID && a.Point == b.Point && a.Angle == b.Angle && a.Weapon == b.Weapon
	}) {
		out["shots"] = r.Shots
	}
	if prev == nil || !slices.Equal(r.Mobs, prev.Mobs) {
		out["mobs"] = r.Mobs
	}
	return out
}
