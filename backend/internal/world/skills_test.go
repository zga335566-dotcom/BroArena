package world

import (
	"broarena/internal/progression"
	"testing"
	"time"
)

func TestSkillAttackDistanceAndDamage(t *testing.T) {
	z := forestZone(t)
	for _, tc := range []struct {
		weapon   string
		up       int
		distance float64
		damage   int
	}{
		{"sword", 1, 34, 0}, {"sword", 2, 34, 4}, {"sword", 2, 35, 0},
		{"bow", 0, 34, 4}, {"bow", 1, 34, 5}, {"bow", 2, 34, 5},
	} {
		p := &Player{ID: 1, Weapon: tc.weapon, Position: Position{X: 776, Y: 3208, HP: 100}}
		b, err := progression.Game.Restore(progression.State{Version: "1", Level: 3, Learned: []string{"core", "up1", "up2"}[:1+tc.up]})
		if err != nil {
			t.Fatal(err)
		}
		p.gear.Bonuses = BonusesFor(b)
		aim := point{X: p.X + tc.distance, Y: p.Y}
		clear(z.mobs)
		z.addMob("dummy", "orc_warrior", "", aim, 20, 0)
		if !z.command(p, Input{Type: "attack", Seq: 1, AimX: aim.X, AimY: aim.Y}, time.UnixMilli(10000)) {
			t.Fatal("attack rejected")
		}
		for i := range 10 {
			z.fly(10000 + int64(i*33))
		}
		if got := 20 - z.mobs["dummy"].HP; got != tc.damage {
			t.Errorf("%+v got %d", tc, got)
		}
	}
}

func TestEnemySwing(t *testing.T) {
	z := forestZone(t)
	p := &Player{ID: 1, Position: Position{X: 105, Y: 3800, HP: 100}}
	z.addMob("orc", "orc_warrior", "", point{X: 95, Y: 3800}, 20, 0)
	m := z.mobs["orc"]
	z.think(m, p, 10, 1000)
	if m.swing != 0 {
		t.Fatal("windup triggered a slash")
	}
	z.think(m, p, 10, 1450)
	z.showMob(m, m.Point)
	if o := z.Objects[m.Key]; o.Swing != 1450 || o.Reach != 30 || p.HP != 97 {
		t.Fatal(o, p.HP)
	}
}

func TestGlobalBuildInBattle(t *testing.T) {
	z := forestZone(t)
	clear(z.mobs)
	p := &Player{ID: 1, Weapon: "sword", Position: Position{X: 776, Y: 3208, HP: 100}}
	st := progression.State{Level: 12, Version: "1", Learned: []string{"core", "up1", "might", "training", "focus", "mind", "flame", "down1", "up2", "up3"}}
	b, err := progression.Game.Restore(st)
	if err != nil {
		t.Fatal(err)
	}
	p.gear.Bonuses = BonusesFor(b)
	if p.maxHealth() != 104 || p.gear.Magic != 1 {
		t.Fatal(p.gear)
	}
	p.hurt(5)
	if p.HP != 96 {
		t.Fatal(p.HP)
	}
	aim := point{X: p.X + 33, Y: p.Y}
	z.addMob("dummy", "orc_warrior", "", aim, 20, 0)
	if !z.command(p, Input{Type: "attack", Seq: 1, AimX: aim.X, AimY: aim.Y}, time.UnixMilli(10000)) {
		t.Fatal("attack")
	}
	m := z.mobs["dummy"]
	if m.HP != 16 || m.Effects.Burn != 5 || p.ready["sword"] != 11600 {
		t.Fatal(m, p.ready)
	}
	b, err = progression.Game.Change(st, "reset-all", "")
	if err != nil {
		t.Fatal(err)
	}
	p.gear.Bonuses = BonusesFor(b)
	if p.gear.Fire != 0 || p.maxHealth() != 100 || p.gear.Defense != 0 {
		t.Fatal(p.gear)
	}
}
