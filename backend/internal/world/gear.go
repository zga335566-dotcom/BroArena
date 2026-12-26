package world

import "broarena/internal/inventory"

type Gear struct {
	inventory.Detail
	Boots, Ring bool
	Up, Down    int
	Courage     int64
}

func (e *Engine) gear(id int64) (Gear, error) {
	if db, ok := e.db.(interface{ Gear(int64) (Gear, error) }); ok {
		return db.Gear(id)
	}
	return Gear{}, nil
}
func (p *Player) maxHealth() int {
	if p.gear.Down >= 3 {
		return 120
	}
	return 100
}
