package persistence

import (
	"broarena/internal/world"
	"encoding/json"
	"strings"
)

func (s *Store) Gear(id int64) (world.Gear, error) {
	var g world.Gear
	var skills, detail string
	e := s.db.QueryRow("SELECT skills,courage_until,coalesce(detail,'{}'),exists(SELECT 1 FROM items WHERE character=c.id AND slot='boots'),exists(SELECT 1 FROM items WHERE character=c.id AND slot LIKE 'ring%') FROM characters c LEFT JOIN items i ON i.character=c.id AND i.slot=c.active_slot WHERE c.id=?", id).Scan(&skills, &g.Courage, &detail, &g.Boots, &g.Ring)
	if e != nil {
		return g, e
	}
	g.Up = strings.Count(skills, "up")
	g.Down = strings.Count(skills, "down")
	e = json.Unmarshal([]byte(detail), &g.Detail)
	return g, e
}
