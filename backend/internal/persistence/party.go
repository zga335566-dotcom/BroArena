package persistence

import (
	"broarena/internal/world"
	"database/sql"
	"strings"
	"time"
)

// Party membership can change only outside party instances. Invitations expire
// and are consumed in the same transaction that adds the member.
func (s *Store) PartyAction(id int64, action, name string, maps world.Catalog) error {
	return s.transaction(func(tx *sql.Tx) error {
		var group, leader int64
		var zone string
		e := tx.QueryRow("SELECT zone,coalesce(party,0),coalesce(leader,0) FROM characters c LEFT JOIN members m ON m.character=c.id LEFT JOIN parties p ON p.id=m.party WHERE c.id=?", id).Scan(&zone, &group, &leader)
		if e != nil {
			return e
		}
		if maps[zone] == nil || maps[zone].Mode == world.Party {
			return world.ErrDenied
		}
		now := time.Now().Unix()
		switch action {
		case "invite":
			var target int64
			if group != 0 && leader != id {
				return world.ErrDenied
			}
			e = tx.QueryRow("SELECT id FROM accounts WHERE nick_key=? AND id!=? AND id NOT IN (SELECT character FROM members)", strings.ToLower(strings.TrimSpace(name)), id).Scan(&target)
			if e != nil {
				return world.ErrDenied
			}
			if group == 0 {
				r, e := tx.Exec("INSERT INTO parties(leader) VALUES(?)", id)
				if e != nil {
					return e
				}
				group, e = r.LastInsertId()
				if e != nil {
					return e
				}
				if _, e = tx.Exec("INSERT INTO members VALUES(?,?)", id, group); e != nil {
					return e
				}
			}
			_, e = tx.Exec("INSERT INTO invitations VALUES(?,?,?) ON CONFLICT(invitee) DO UPDATE SET party=excluded.party,expires=excluded.expires", target, group, now+60)
		case "accept":
			if group != 0 {
				return world.ErrDenied
			}
			e = tx.QueryRow("SELECT party FROM invitations JOIN parties ON parties.id=party JOIN accounts ON accounts.id=leader WHERE invitee=? AND expires>? AND nick_key=?", id, now, strings.ToLower(strings.TrimSpace(name))).Scan(&group)
			if e != nil {
				return world.ErrDenied
			}
			if _, e = tx.Exec("INSERT INTO members VALUES(?,?)", id, group); e != nil {
				return e
			}
			_, e = tx.Exec("DELETE FROM invitations WHERE invitee=?", id)
		case "leave":
			if group == 0 {
				return world.ErrDenied
			}
			if _, e = tx.Exec("DELETE FROM members WHERE character=?", id); e != nil {
				return e
			}
			if leader == id {
				if _, e = tx.Exec("DELETE FROM invitations WHERE party=?", group); e != nil {
					return e
				}
				if _, e = tx.Exec("DELETE FROM parties WHERE id=? AND NOT EXISTS(SELECT 1 FROM members WHERE party=?)", group, group); e != nil {
					return e
				}
				_, e = tx.Exec("UPDATE parties SET leader=(SELECT min(character) FROM members WHERE party=?) WHERE id=?", group, group)
			}
		default:
			return world.ErrDenied
		}
		return e
	})
}
