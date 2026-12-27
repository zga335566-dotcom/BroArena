// Package network exposes the v2 command protocol and compatible account API.
package network

import (
	"broarena/internal/auth"
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"broarena/internal/world"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/coder/websocket"
	"io"
	"log/slog"
	"net"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type Store interface {
	Progression(int64) (progression.Build, error)
	ChangeProgression(int64, int64, string, string, string) (progression.Build, error)
	Graves(world.Key, world.Position) ([]any, error)
	Take(int64, world.Key, world.Position, string, string) (inventory.Item, error)
	Command(int64, inventory.Command, world.Position, bool) error
	Character(int64, bool) (map[string]any, error)
	Move(int64, inventory.Move, bool) error
	auth.Store
	PartyAction(int64, string, string, world.Catalog) error
	Ping() error
	Stats() sql.DBStats
}
type window struct {
	start time.Time
	used  int
}
type Server struct {
	slow              atomic.Int64
	frames            frameCache
	tickets           map[string]ticket
	ctx               context.Context
	auth              *auth.Service
	store             Store
	engine            *world.Engine
	origin            string
	mu                sync.Mutex
	limits            map[string]window
	wsErrors, writeNS atomic.Int64
}

func New(ctx context.Context, db Store, e *world.Engine, origin string) http.Handler {
	s := &Server{ctx: ctx, auth: auth.New(db), store: db, engine: e, origin: origin, limits: map[string]window{}}
	s.tickets = make(map[string]ticket)
	m := http.NewServeMux()
	m.HandleFunc("POST /api/world/ticket", s.account)
	m.HandleFunc("POST /api/world/action", s.account)
	m.HandleFunc("POST /api/world/status", s.account)
	m.HandleFunc("GET /api/progression", s.account)
	for _, op := range []string{"learn", "reset", "reset-all"} {
		m.HandleFunc("POST /api/progression/"+op, s.account)
	}
	m.HandleFunc("POST /api/character/command", s.account)
	m.HandleFunc("POST /api/character/reset", s.account)
	m.HandleFunc("GET /api/graves", s.account)
	m.HandleFunc("POST /api/graves/take", s.account)
	m.HandleFunc("GET /api/character", s.account)
	m.HandleFunc("GET /api/stash", s.account)
	m.HandleFunc("POST /api/inventory/move", s.account)
	m.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		if db.Ping() != nil {
			fail(w, 503)
			return
		}
		reply(w, 200, map[string]bool{"ready": true})
	})
	m.HandleFunc("GET /metrics", s.metrics)
	m.HandleFunc("GET /api/world/ws", s.socket)
	m.HandleFunc("POST /api/auth/register", s.sign)
	m.HandleFunc("POST /api/auth/login", s.sign)
	m.HandleFunc("GET /api/auth/me", s.account)
	m.HandleFunc("POST /api/auth/logout", s.account)
	m.HandleFunc("POST /api/auth/nick", s.account)
	m.HandleFunc("POST /api/party/{action}", s.account)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if o := r.Header.Get("Origin"); o != "" && o != origin || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			fail(w, 403)
			return
		}
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		ip = clientIP(ip, r)
		if !s.allow("http:"+ip, 300) {
			fail(w, 429)
			return
		}
		m.ServeHTTP(w, r)
	})
}
func (s *Server) allow(key string, max int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	w, ok := s.limits[key]
	now := time.Now()
	if !ok && len(s.limits) >= 8192 {
		for k, v := range s.limits {
			if now.Sub(v.start) >= time.Minute {
				delete(s.limits, k)
			}
		}
		if len(s.limits) >= 8192 {
			return false
		}
	}
	if now.Sub(w.start) >= time.Minute {
		w = window{start: now}
	}
	if w.used >= max {
		return false
	}
	w.used++
	s.limits[key] = w
	return true
}
func clientIP(ip string, r *http.Request) string {
	if net.ParseIP(ip).IsLoopback() {
		parts := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
		if addr := net.ParseIP(strings.TrimSpace(parts[len(parts)-1])); addr != nil {
			return addr.String()
		}
	}
	return ip
}
func reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, code int) {
	reply(w, code, map[string]string{"error": http.StatusText(code)})
}
func decode(r io.Reader, v any) bool {
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	return d.Decode(v) == nil && d.Decode(new(any)) == io.EOF
}
func body(w http.ResponseWriter, r *http.Request, v any) bool {
	if !decode(http.MaxBytesReader(w, r.Body, 4096), v) {
		fail(w, 400)
		return false
	}
	return true
}
func token(r *http.Request) string {
	if t := r.Header.Get("X-Broarena-Session"); t != "" {
		return t
	}
	if c, e := r.Cookie("broarena_session"); e == nil {
		return c.Value
	}
	return ""
}
func (s *Server) cookie(w http.ResponseWriter, t string, age int) {
	http.SetCookie(w, &http.Cookie{Name: "broarena_session", Value: t, Path: "/", HttpOnly: true, Secure: strings.HasPrefix(s.origin, "https://"), SameSite: http.SameSiteLaxMode, MaxAge: age})
}
func (s *Server) sign(w http.ResponseWriter, r *http.Request) {
	var c auth.Credentials
	if !body(w, r, &c) {
		return
	}
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip = clientIP(ip, r)
	if !s.allow("sign:"+ip, 30) || !s.allow("login:"+strings.ToLower(strings.TrimSpace(c.Login)), 10) {
		fail(w, 429)
		return
	}
	create := r.URL.Path == "/api/auth/register"
	u, t, e := s.auth.Authenticate(c, create)
	switch e {
	case nil:
	case auth.ErrInvalid:
		reply(w, 401, map[string]string{"error": "Проверьте логин и пароль."})
		return
	case auth.ErrConflict:
		fail(w, 409)
		return
	case auth.ErrBusy:
		fail(w, 429)
		return
	default:
		slog.Error("authentication storage failure")
		fail(w, 500)
		return
	}
	status := 200
	if create {
		status = 201
	}
	s.cookie(w, t, 0)
	reply(w, status, struct {
		auth.User
		Token string `json:"token"`
	}{u, t})
}
func (s *Server) account(w http.ResponseWriter, r *http.Request) {
	t := token(r)
	u, e := s.auth.Current(t)
	if e != nil {
		fail(w, 401)
		return
	}
	switch r.URL.Path {
	case "/api/progression", "/api/progression/learn", "/api/progression/reset", "/api/progression/reset-all":
		s.progress(w, r, u.ID, u.Nick)
	case "/api/world/status":
		if pos, ok, sleeping := s.engine.Status(u.ID); ok {
			reply(w, 200, map[string]any{"present": true, "sleeping": sleeping, "x": pos.X, "y": pos.Y, "hp": pos.HP, "map": pos.Map, "dead": pos.HP <= 0, "facing": pos.Facing})
		} else {
			reply(w, 200, map[string]bool{"present": false})
		}
	case "/api/world/action":
		var action world.Action
		if !body(w, r, &action) {
			return
		}
		pos, err := s.engine.Act(u.ID, action)
		if err != nil {
			fail(w, 409)
			return
		}
		reply(w, 200, pos)
	case "/api/graves", "/api/graves/take":
		k, p, ok := s.engine.Instance(u.ID)
		if !ok {
			fail(w, 409)
			return
		}
		if r.Method == "GET" {
			list, err := s.store.Graves(k, p)
			if err != nil {
				fail(w, 500)
				return
			}
			reply(w, 200, map[string]any{"graves": list})
			return
		}
		var take struct{ ID, UID string }
		if !body(w, r, &take) {
			return
		}
		item, err := s.store.Take(u.ID, k, p, take.ID, take.UID)
		if err != nil {
			fail(w, 409)
			return
		}
		reply(w, 200, map[string]any{"item": item})
	case "/api/character/reset":
		if s.engine.Reset(u.ID) != nil {
			fail(w, 409)
			return
		}
		fallthrough
	case "/api/character", "/api/stash":
		stash := r.URL.Path == "/api/stash"
		state, err := s.store.Character(u.ID, stash)
		if err != nil {
			fail(w, 500)
			return
		}
		if p, ok, _ := s.engine.Status(u.ID); ok && !stash {
			state["location"] = p
		}
		reply(w, 200, state)
	case "/api/character/command":
		var input struct {
			inventory.Command
			Revision *int64 `json:"revision"`
		}
		if u.Nick == "" || !decode(http.MaxBytesReader(w, r.Body, 24576), &input) || input.Revision == nil {
			fail(w, 400)
			return
		}
		c := input.Command
		c.Revision = *input.Revision
		if c.Kind == "skill" {
			if !legacySkill(c.Value) || len(c.Moves) != 0 {
				fail(w, 400)
				return
			}
			b, err := s.changeProgress(u.ID, c.Revision, progression.Game.Version(), "learn", c.Value)
			if err != nil {
				fail(w, 409)
				return
			}
			reply(w, 200, map[string]int64{"revision": b.Revision})
			return
		}
		if err := s.engine.EquipmentChange(u.ID, func() error {
			p, ok := s.engine.Current(u.ID)
			if !ok {
				return inventory.Conflict
			}
			return s.store.Command(u.ID, c, p, s.engine.NearStash(u.ID))
		}); err != nil {
			fail(w, 409)
			return
		}
		reply(w, 200, map[string]int64{"revision": c.Revision + 1})
	case "/api/inventory/move":
		var cmd inventory.Move
		if !body(w, r, &cmd) {
			return
		}
		if u.Nick == "" {
			fail(w, 403)
			return
		}
		if err := s.engine.EquipmentChange(u.ID, func() error { return s.store.Move(u.ID, cmd, s.engine.NearStash(u.ID)) }); err != nil {
			if errors.Is(err, inventory.Conflict) {
				fail(w, 409)
			} else {
				fail(w, 500)
			}
			return
		}
		reply(w, 200, map[string]int64{"revision": cmd.Revision + 1})
	case "/api/world/ticket":
		s.issueTicket(w, t)
	case "/api/auth/me":
		reply(w, 200, u)
	case "/api/auth/logout":
		if s.store.Logout(auth.Digest(t)) != nil {
			fail(w, 500)
			return
		}
		s.cookie(w, "", -1)
		reply(w, 200, map[string]bool{"ok": true})
	case "/api/auth/nick":
		var b struct{ Nick string }
		if !body(w, r, &b) {
			return
		}
		u, e = s.auth.Name(u, b.Nick)
		if e != nil {
			if errors.Is(e, auth.ErrConflict) {
				fail(w, 409)
			} else {
				fail(w, 400)
			}
			return
		}
		reply(w, 200, u)
	default:
		var b struct{ Nick string }
		if !body(w, r, &b) {
			return
		}
		if u.Nick == "" || s.store.PartyAction(u.ID, r.PathValue("action"), b.Nick, s.engine.Maps) != nil {
			fail(w, 403)
			return
		}
		reply(w, 200, map[string]bool{"ok": true})
	}
}
func (s *Server) metrics(w http.ResponseWriter, r *http.Request) {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	if !net.ParseIP(ip).IsLoopback() || r.Header.Get("X-Forwarded-For") != "" {
		fail(w, 403)
		return
	}
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	db := s.store.Stats()
	fmt.Fprintf(w, "broarena_slow_disconnects_total %d\n", s.slow.Load())
	e := s.engine
	fmt.Fprintf(w, "broarena_step_overruns_total %d\nbroarena_checkpoint_ns %d\n", e.Overruns.Load(), e.SaveNS.Load())
	fmt.Fprintf(w, "broarena_sleeping %d\n", e.Sleeping())
	fmt.Fprintf(w, "broarena_heap_bytes %d\nbroarena_players %d\nbroarena_ticks_total %d\nbroarena_step_ns %d\nbroarena_publish_ns %d\nbroarena_write_ns %d\nbroarena_drops_total %d\nbroarena_ws_errors_total %d\nbroarena_save_errors_total %d\nbroarena_db_wait_total %d\nbroarena_db_wait_seconds_total %f\n", mem.HeapAlloc, e.Online(), e.Ticks.Load(), e.StepNS.Load(), e.PublishNS.Load(), s.writeNS.Load(), e.Drops.Load(), s.wsErrors.Load(), e.SaveErrors.Load(), db.WaitCount, db.WaitDuration.Seconds())
}
func (s *Server) socket(w http.ResponseWriter, r *http.Request) {
	if r.URL.RawQuery != "" || r.Header.Get("Origin") != s.origin {
		fail(w, 403)
		return
	}
	t := r.Header.Get("X-Broarena-Session")
	var u auth.User
	var e error
	if t != "" {
		u, e = s.auth.Current(t)
		if e != nil || u.Nick == "" {
			fail(w, 401)
			return
		}
	}
	conn, e := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{s.origin}, Subprotocols: []string{protocol, "broarena.v2"}})
	if e != nil {
		return
	}
	defer conn.CloseNow()
	bin := conn.Subprotocol() == protocol
	if !bin && conn.Subprotocol() != "broarena.v2" {
		return
	}
	conn.SetReadLimit(1024)
	if t == "" {
		deadline, stop := context.WithTimeout(s.ctx, 3*time.Second)
		kind, data, err := conn.Read(deadline)
		stop()
		if err != nil || kind != websocket.MessageText {
			return
		}
		t = s.redeem(string(data))
		u, e = s.auth.Current(t)
		if e != nil || u.Nick == "" {
			return
		}
	}
	c, e := s.engine.Join(u.ID, u.Nick)
	if e != nil {
		return
	}
	defer s.engine.Leave(c)
	echo := make(chan []byte, 1)
	ctx, cancel := context.WithCancel(s.ctx)
	defer cancel()
	go func() {
		defer cancel()
		var rate window
		for {
			typ, b, e := conn.Read(ctx)
			if e != nil {
				return
			}
			if time.Since(rate.start) >= time.Second {
				rate = window{start: time.Now()}
			}
			rate.used++
			if bin && typ == websocket.MessageBinary && len(b) == 5 && b[0] == 0 && rate.used <= 60 {
				select {
				case echo <- b:
				default:
				}
				continue
			}
			var i world.Input
			valid := false
			if bin {
				valid = typ == websocket.MessageBinary && readInput(b, &i)
			} else {
				valid = typ == websocket.MessageText && decode(strings.NewReader(string(b)), &i)
			}
			if rate.used > 60 || !valid || (i.Type != "move" && i.Type != "attack" && i.Type != "pierce" && i.Type != "haste") {
				s.wsErrors.Add(1)
				return
			}
			select {
			case c.Inputs <- i:
			default:
				s.engine.Drops.Add(1)
			}
		}
	}()
	var stream replication
	ping := time.NewTicker(5 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.Done:
			return
		case reply := <-echo:
			deadline, stop := context.WithTimeout(ctx, time.Second)
			err := conn.Write(deadline, websocket.MessageBinary, reply)
			stop()
			if err != nil {
				return
			}
		case <-ping.C:
			if _, err := s.auth.Current(t); err != nil {
				return
			}
			deadline, stop := context.WithTimeout(ctx, 2*time.Second)
			e = conn.Ping(deadline)
			if e != nil && errors.Is(deadline.Err(), context.DeadlineExceeded) {
				s.slow.Add(1)
			}
			stop()
			if e != nil {
				s.wsErrors.Add(1)
				return
			}
		case f := <-c.Frames:
			start := time.Now()
			var data []byte
			var err error
			kind := websocket.MessageText
			if bin {
				kind = websocket.MessageBinary
				data, err = stream.encode(f, u.ID)
			} else {
				data, err = s.frames.encode(f, u.ID)
			}
			if err != nil {
				return
			}
			deadline, stop := context.WithTimeout(ctx, time.Second)
			e = conn.Write(deadline, kind, data)
			if bin && e == nil {
				stream.previous = f
			}
			if e != nil && errors.Is(deadline.Err(), context.DeadlineExceeded) {
				s.slow.Add(1)
			}
			stop()
			s.writeNS.Store(time.Since(start).Nanoseconds())
			if e != nil {
				s.wsErrors.Add(1)
				return
			}
		}
	}
}
