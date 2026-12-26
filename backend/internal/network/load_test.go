package network_test

import (
	"broarena/internal/auth"
	"broarena/internal/world"
	"context"
	"encoding/json"
	"fmt"
	"github.com/coder/websocket"
	"os"
	"runtime"
	"sort"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Opt-in loopback test. Inject synthetic identities into a disposable database.
// Traffic includes JSON payloads only. Client CPU and heap are included.
func TestLoad(t *testing.T) {
	if os.Getenv("BROARENA_LOAD") != "1" {
		t.Skip("set BROARENA_LOAD=1")
	}
	for _, count := range []int{2, 10, 25, 50, 100} {
		t.Run(fmt.Sprint(count), func(t *testing.T) {
			pos := world.Position{Map: "first-hall", X: 120, Y: 136, Facing: 1, HP: 100}
			if os.Getenv("BROARENA_FOREST") == "1" {
				pos = world.Position{Map: "dense-forest", X: 776, Y: 3208, Facing: 1, HP: 100}
			}
			s := startAt(t, t.TempDir()+"/load.sqlite", world.Open, pos)
			clients := make([]*websocket.Conn, count)
			for i := range clients {
				tok := auth.Secret()
				name := fmt.Sprintf("guest%d", i)
				u, err := s.store.Register(name, []byte{1}, []byte{1}, auth.Digest(tok), time.Now().Unix()+300)
				if err != nil {
					t.Fatal(err)
				}
				if err = s.store.Nickname(u.ID, "Player"+name); err != nil {
					t.Fatal(err)
				}
				clients[i] = s.ws(tok)
				clients[i].SetReadLimit(1 << 20)
			}
			var bytes, frames, errors atomic.Int64
			var slowFailures atomic.Int64
			delivered := make([]int, count)
			var mu sync.Mutex
			var samples []int64
			ctx, cancel := context.WithCancel(t.Context())
			stop := time.AfterFunc(8*time.Second, cancel)
			defer stop.Stop()
			defer cancel()
			var wg sync.WaitGroup
			start := time.Now()
			cpu := cpuSeconds()
			for index, conn := range clients {
				wg.Go(func() {
					ticker := time.NewTicker(50 * time.Millisecond)
					defer ticker.Stop()
					for seq := 1; ; seq++ {
						select {
						case <-ctx.Done():
							return
						case <-ticker.C:
							dx := 1
							if seq/12%2 == 1 {
								dx = -1
							}
							msg := []byte(fmt.Sprintf(`{"type":"move","seq":%d,"dx":%d,"dy":0}`, seq, dx))
							if err := conn.Write(ctx, websocket.MessageText, msg); err != nil {
								if ctx.Err() == nil {
									t.Logf("write %d at %v: %v", index, time.Since(start), err)
									if index == 0 {
										slowFailures.Add(1)
									} else {
										errors.Add(1)
									}
								}
								return
							}
							bytes.Add(int64(len(msg)))
						}
					}
				})
				wg.Go(func() {
					for ctx.Err() == nil {
						if index == 0 {
							time.Sleep(220 * time.Millisecond)
						}
						_, msg, err := conn.Read(ctx)
						if err != nil {
							if ctx.Err() == nil {
								t.Logf("read %d at %v: %v", index, time.Since(start), err)
								if index == 0 {
									slowFailures.Add(1)
								} else {
									errors.Add(1)
								}
							}
							return
						}
						bytes.Add(int64(len(msg)))
						frames.Add(1)
						delivered[index]++
						if index == 0 {
							continue
						}
						var f struct{ T int64 }
						if json.Unmarshal(msg, &f) != nil {
							errors.Add(1)
							return
						}
						mu.Lock()
						samples = append(samples, time.Now().UnixMilli()-f.T)
						mu.Unlock()
					}
				})
			}
			wg.Wait()
			for i, n := range delivered {
				if n == 0 || i != 0 && n < 80 {
					t.Errorf("client %d got only %d frames", i, n)
				}
			}
			resp, err := s.Client().Get(s.URL + "/metrics")
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			var disconnected int
			if _, err := fmt.Fscanf(resp.Body, "broarena_slow_disconnects_total %d\n", &disconnected); err != nil {
				t.Fatal(err)
			}
			t.Logf("confirmed slow disconnects=%d slow client read/write failures=%d", disconnected, slowFailures.Load())
			if disconnected != 1 || slowFailures.Load() == 0 {
				t.Error("slow peer timeout missing or affected other peers")
			}
			elapsed := time.Since(start).Seconds()
			var mem runtime.MemStats
			runtime.ReadMemStats(&mem)
			sort.Slice(samples, func(i, j int) bool { return samples[i] < samples[j] })
			if len(samples) == 0 {
				t.Fatal("no snapshots")
			}
			t.Logf("players=%d frames/s=%.1f JSON_KiB/s=%.1f p95_frame_age_ms=%d heap_MiB=%.1f cpu_cores=%.2f errors=%d", count, float64(frames.Load())/elapsed, float64(bytes.Load())/elapsed/1024, samples[len(samples)*95/100], float64(mem.HeapAlloc)/(1<<20), (cpuSeconds()-cpu)/elapsed, errors.Load())
			if errors.Load() > 0 {
				t.Fail()
			}
		})
	}
}
