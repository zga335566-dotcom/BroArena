package world

import (
	"math"
	"sort"
	"time"
)

// One grid per instance. A 3-cell margin covers the camera and fast projectiles.
// The small Thunderfang arena and its encounter-wide warnings always fit in view.
const cellSize = 256
const margin = 3

type cell struct{ x, y int }

func at(x, y float64) cell { return cell{int(math.Floor(x / cellSize)), int(math.Floor(y / cellSize))} }

type Object struct {
	Swing      int64   `json:"swing,omitempty"`
	Reach      float64 `json:"reach,omitempty"`
	Returned   int64   `json:"returned,omitempty"`
	Trophy     string  `json:"trophy,omitempty"`
	Count      int     `json:"count,omitempty"`
	Category   string  `json:"category,omitempty"`
	Windup     int64   `json:"windup,omitempty"`
	Angle      float64 `json:"angle,omitempty"`
	ID         string  `json:"id"`
	Kind       string  `json:"kind"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
	HP         int     `json:"hp,omitempty"`
	VX         float64 `json:"vx,omitempty"`
	VY         float64 `json:"vy,omitempty"`
	Generation int64   `json:"gen,omitempty"`
}
type bucket struct {
	players []*Player
	objects []Object
}

// Rebuild moving memberships once per publish. An absent entity is no longer
// visible, not necessarily dead. No per-client history or exit events required.
func (z *Zone) views(now time.Time, emit func(int64, *Snapshot)) {
	if len(z.Players) == 0 || z.runtime != nil && len(z.clients) == 0 {
		return
	}
	small := z.Terrain != nil && z.Terrain.Width*16 <= margin*cellSize && z.Terrain.Height*16 <= margin*cellSize
	grid := map[cell]*bucket{}
	get := func(x, y float64) *bucket {
		k := cell{}
		if !small {
			k = at(x, y)
		}
		b := grid[k]
		if b == nil {
			b = &bucket{}
			grid[k] = b
		}
		return b
	}
	for _, p := range z.Players {
		if p.Sleeping && p.SleepUntil <= now.UnixMilli() {
			continue
		}
		b := get(p.X, p.Y)
		b.players = append(b.players, p)
	}
	for _, o := range z.Objects {
		b := get(o.X, o.Y)
		b.objects = append(b.objects, o)
	}
	for k, observers := range grid {
		if len(observers.players) == 0 {
			continue
		}
		frame := &Snapshot{Type: "snapshot", Tick: z.Tick, T: now.UnixMilli(), Mode: z.Key.Mode, Objects: []Object{}}
		if z.runtime != nil {
			frame.StepUS = z.cost / 1000
		}
		if z.encounter != nil {
			frame.Cleared = len(z.mobs) == 0
			if z.wave > 0 {
				frame.Wave = z.wave
				frame.NextWave = z.nextWave
			}
			frame.Chest = z.chest
			frame.Armor = z.armor
		}
		if z.raid != nil {
			r := z.raid.Snapshot()
			frame.Raid = &r
		}
		r := margin
		if small {
			r = 0
		}
		for x := k.x - r; x <= k.x+r; x++ {
			for y := k.y - r; y <= k.y+r; y++ {
				if b := grid[cell{x, y}]; b != nil {
					for _, p := range b.players {
						frame.Players = append(frame.Players, *p)
					}
					frame.Objects = append(frame.Objects, b.objects...)
				}
			}
		}
		sort.Slice(frame.Players, func(i, j int) bool { return frame.Players[i].ID < frame.Players[j].ID })
		sort.Slice(frame.Objects, func(i, j int) bool { return frame.Objects[i].ID < frame.Objects[j].ID })
		for _, p := range observers.players {
			if !p.Sleeping {
				emit(p.ID, frame)
			}
		}
	}
}
