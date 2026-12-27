package main

import (
	"broarena/internal/network"
	"broarena/internal/persistence"
	"broarena/internal/world"
	"context"
	"errors"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("stopped", "error", err)
		os.Exit(1)
	}
}
func run() error {
	addr := flag.String("addr", "127.0.0.1:8093", "listen address")
	origin := flag.String("origin", "http://127.0.0.1:8093", "browser origin")
	root := flag.String("root", "", "client build directory")
	dir := flag.String("maps", "../public/maps", "map directory")
	path := flag.String("db", "broarena.sqlite", "database path")
	zones := flag.String("zones", "zones.json", "access rules")
	edit := flag.Bool("editor", false, "allow loopback map editing in development")
	flag.Parse()
	maps, err := world.Load(*dir, *zones)
	if err != nil {
		return err
	}
	x, y, err := maps["first-hall"].Spawn()
	if err != nil {
		return err
	}
	db, err := persistence.Open(*path, world.Position{Map: "first-hall", X: x, Y: y, HP: 100, Facing: 1})
	if err != nil {
		return err
	}
	defer db.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	engine := world.New(maps, db)
	handler := network.Maps(*dir, *origin, *edit, network.New(ctx, db, engine, *origin))
	if *root != "" {
		handler, err = network.Static(*root, handler)
		if err != nil {
			return err
		}
	}
	srv := http.Server{Addr: *addr, Handler: handler, ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 8 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384}
	if err = engine.RestoreOffline(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- engine.Run(ctx) }()
	serving := make(chan error, 1)
	go func() { serving <- srv.ListenAndServe() }()
	slog.Info("starting", "address", *addr, "maps", len(maps))
	select {
	case <-ctx.Done():
	case err = <-serving:
		stop()
	}
	grace, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	return errors.Join(err, srv.Shutdown(grace), <-done)
}
