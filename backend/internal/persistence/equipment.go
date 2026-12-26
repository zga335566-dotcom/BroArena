package persistence

func (s *Store) Equipped(id int64) (string, error) {
	var weapon string
	e := s.db.QueryRow("SELECT coalesce(weapon,'') FROM characters c LEFT JOIN items i ON i.character=c.id AND i.slot=c.active_slot WHERE c.id=?", id).Scan(&weapon)
	return weapon, e
}
