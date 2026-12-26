package world

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

type slowDisk struct {
	Storage
	entered, release chan struct{}
	block            sync.Once
}

func (d *slowDisk) Load(id int64) (Position, int64, error) {
	return Position{Map: "first-hall", X: 120, Y: 136, HP: 100}, 0, nil
}
func (d *slowDisk) Equipped(int64) (string, error) { return "sword", nil }
func (d *slowDisk) Zone(Key) ([]byte, error)       { return nil, nil }
func (d *slowDisk) Save(map[int64]Position) error  { return nil }
func (d *slowDisk) SaveZone(k Key, b []byte) error {
	var err error
	d.block.Do(func() { close(d.entered); <-d.release; err = errors.New("temporary write failure") })
	return err
}
func TestIndependentInstances(t *testing.T) {
	maps, err := Load("../../../public/maps", "../../zones.json")
	if err != nil {
		t.Fatal(err)
	}
	disk := &slowDisk{entered: make(chan struct{}), release: make(chan struct{})}
	e := New(maps, disk)
	a, err := e.Join(1, "A")
	if err != nil {
		t.Fatal(err)
	}
	b, err := e.Join(2, "B")
	if err != nil {
		t.Fatal(err)
	}
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- e.Run(ctx) }()
	release := sync.OnceFunc(func() { close(disk.release) })
	defer func() {
		release()
		stop()
		if err := <-done; err != nil {
			t.Error(err)
		}
	}()
	wait := func(c *Client) {
		limit := time.After(time.Second)
		for range 4 {
			select {
			case <-c.Frames:
			case <-limit:
				t.Fatal("stalled instance", c.ID)
			}
		}
	}
	z := e.zones[a.Key]
	z.mu.Lock()
	unlock := sync.OnceFunc(z.mu.Unlock)
	defer unlock()
	wait(b)
	unlock()
	saved := make(chan error, 1)
	go func() { saved <- e.flush() }()
	select {
	case <-disk.entered:
	case <-time.After(time.Second):
		t.Fatal("no write")
	}
	wait(a)
	wait(b)
	release()
	if <-saved == nil || e.SaveErrors.Load() != 1 {
		t.Fatal("lost save failure")
	}
	if err := e.flush(); err != nil {
		t.Fatal(err)
	}
}
