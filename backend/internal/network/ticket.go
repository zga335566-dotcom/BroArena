package network

import (
	"broarena/internal/auth"
	"net/http"
	"time"
)

// Browser sockets cannot set the per-tab header. Exchange it over HTTP
// for a single-use first frame so two tabs can share a cookie jar safely.
type ticket struct {
	session string
	until   time.Time
}

func (s *Server) issueTicket(w http.ResponseWriter, token string) {
	s.mu.Lock()
	now := time.Now()
	for id, t := range s.tickets {
		if !now.Before(t.until) {
			delete(s.tickets, id)
		}
	}
	if len(s.tickets) >= 2048 {
		s.mu.Unlock()
		fail(w, 429)
		return
	}
	id := auth.Secret()
	s.tickets[id] = ticket{token, now.Add(10 * time.Second)}
	s.mu.Unlock()
	reply(w, 200, map[string]string{"ticket": id})
}
func (s *Server) redeem(id string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.tickets[id]
	delete(s.tickets, id)
	if time.Now().Before(t.until) {
		return t.session
	}
	return ""
}
