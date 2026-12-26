package network_test

import (
	"broarena/internal/network"
	"broarena/internal/persistence"
	"broarena/internal/world"
	"context"
	"encoding/json"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const origin = "http://127.0.0.1:8093"

type testServer struct {
	*httptest.Server
	t     *testing.T
	stop  context.CancelFunc
	done  chan error
	store *persistence.Store
}

func start(t *testing.T, path string, mode world.Mode) *testServer {
	return startAt(t, path, mode, world.Position{Map: "first-hall", X: 120, Y: 136, Facing: 1, HP: 100})
}
func startAt(t *testing.T, path string, mode world.Mode, pos world.Position) *testServer {
	maps, err := world.Load("../../../public/maps", "../../zones.json")
	if err != nil {
		t.Fatal(err)
	}
	maps[pos.Map].Mode = mode
	db, err := persistence.Open(path, pos)
	if err != nil {
		t.Fatal(err)
	}
	e := world.New(maps, db)
	ctx, stop := context.WithCancel(t.Context())
	s := &testServer{httptest.NewServer(network.New(ctx, db, e, origin)), t, stop, make(chan error, 1), db}
	go func() { s.done <- e.Run(ctx) }()
	t.Cleanup(s.close)
	return s
}
func (s *testServer) close() {
	if s.stop == nil {
		return
	}
	s.stop()
	s.stop = nil
	s.Server.Close()
	if err := <-s.done; err != nil {
		s.t.Error(err)
	}
	if err := s.store.Close(); err != nil {
		s.t.Error(err)
	}
}
func (s *testServer) call(path, token, data string, want int) string {
	s.t.Helper()
	method := "POST"
	if data == "" {
		method = "GET"
	}
	req, _ := http.NewRequest(method, s.URL+"/api/"+path, strings.NewReader(data))
	req.Header.Set("X-Broarena-Session", token)
	req.Header.Set("Origin", origin)
	resp, e := s.Client().Do(req)
	if e != nil {
		s.t.Fatal(e)
	}
	defer resp.Body.Close()
	if resp.StatusCode != want {
		s.t.Fatalf("%s got %d expected %d", path, resp.StatusCode, want)
	}
	var out struct{ Token string }
	if e = json.NewDecoder(resp.Body).Decode(&out); e != nil {
		s.t.Fatal(e)
	}
	return out.Token
}
func (s *testServer) register(name string) string {
	token := s.call("auth/register", "", "{\"login\":\"user"+name+"\",\"password\":\"test-example\"}", 201)
	s.call("auth/nick", token, "{\"nick\":\""+name+"\"}", 200)
	return token
}
func (s *testServer) ws(token string) *websocket.Conn {
	return s.connect(token, "broarena.v2")
}
func (s *testServer) connect(token, protocol string) *websocket.Conn {
	h := http.Header{}
	h.Set("Origin", origin)
	h.Set("X-Broarena-Session", token)
	c, _, e := websocket.Dial(s.t.Context(), "ws"+s.URL[4:]+"/api/world/ws", &websocket.DialOptions{HTTPHeader: h, Subprotocols: []string{protocol}})
	if e != nil {
		s.t.Fatal(e)
	}
	s.t.Cleanup(func() { c.CloseNow() })
	return c
}
func observe(t *testing.T, c *websocket.Conn, n int, name string, min float64) float64 {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	for {
		var f world.Snapshot
		if e := wsjson.Read(ctx, c, &f); e != nil {
			t.Fatal(e)
		}
		if len(f.Players) > n {
			t.Fatal("instance leak", f)
		}
		if len(f.Players) == n {
			for _, p := range f.Players {
				if p.Nick == name && p.X >= min {
					return p.X
				}
			}
		}
	}
}
func TestSessionsAndInstances(t *testing.T) {
	file := t.TempDir() + "/world.db"
	s := start(t, file, world.Solo)
	a, b, c, d := s.register("Alpha"), s.register("Bravo"), s.register("Gamma"), s.register("Delta")
	s.call("auth/login", "", "{\"login\":\"userAlpha\",\"password\":\"incorrect\"}", 401)
	s.call("auth/login", "", "{\"login\":\"userAlpha\",\"password\":\"test-example\"}", 200)
	s.call("party/accept", b, `{"nick":"Alpha"}`, 403)
	s.call("party/invite", a, `{"nick":"Bravo"}`, 200)
	s.call("party/accept", b, `{"nick":"Alpha"}`, 200)
	s.call("party/invite", c, `{"nick":"Delta"}`, 200)
	s.call("party/accept", d, `{"nick":"Gamma"}`, 200)
	ca, cb := s.ws(a), s.ws(b)
	observe(t, ca, 1, "Alpha", 120)
	observe(t, cb, 1, "Bravo", 120)
	s.close()
	s = start(t, file, world.Party)
	ca, cb, cc, cd := s.ws(a), s.ws(b), s.ws(c), s.ws(d)
	observe(t, ca, 2, "Bravo", 120)
	observe(t, cb, 2, "Alpha", 120)
	observe(t, cc, 2, "Delta", 120)
	observe(t, cd, 2, "Gamma", 120)
	s.call("party/leave", b, "{}", 403)
	if e := wsjson.Write(t.Context(), ca, world.Input{Type: "move", Seq: 1, DX: 1}); e != nil {
		t.Fatal(e)
	}
	x := observe(t, cb, 2, "Alpha", 125)
	ca.CloseNow()
	observe(t, s.ws(a), 2, "Alpha", x)
	s.close()
	s = start(t, file, world.Open)
	s.call("party/leave", a, "{}", 200)
	ca = s.ws(a)
	s.ws(b)
	s.ws(c)
	s.ws(d)
	observe(t, ca, 4, "Alpha", x)
	s.call("auth/logout", a, "{}", 200)
	s.call("auth/me", a, "", 401)
}
