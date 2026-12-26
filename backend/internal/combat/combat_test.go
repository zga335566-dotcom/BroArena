package combat

import "testing"

func TestWeapons(t *testing.T) {
	if len(weapons) != 27 {
		t.Fatal(len(weapons))
	}
	for id, w := range weapons {
		t.Run(id, func(t *testing.T) {
			a := Attack{Weapon: w, Suffix: "bleed", Power: 1}
			target := &Target{Point: Point{22, 0}, HP: 100, MaxHP: 100}
			if w.Reach > 0 {
				target.X = w.Reach
				if len(a.Melee(Point{}, Point{100, 0}, []*Target{target})) != 1 {
					t.Fatal("reach")
				}
				target.X++
				if len(a.Melee(Point{}, Point{100, 0}, []*Target{target})) > 0 {
					t.Fatal("outside reach")
				}
			}
			if w.Speed > 0 {
				s := a.Fire(1, Point{}, Point{100, 4})
				hits, alive := s.Fly(2, []*Target{target})
				if alive || len(hits) != 1 {
					t.Fatal("projectile")
				}
			}
			a.Hit(target, nil, 0)
			if target.Effects.Bleed != 1 {
				t.Fatal("suffix")
			}
			if id == "firestaff" || id == "poisonstaff" {
				if target.Effects.Tick(1000) == 0 {
					t.Fatal("status")
				}
			} else if target.HP >= 100 {
				t.Fatal("damage")
			}
		})
	}
}
func TestBossSweep(t *testing.T) {
	boss := &Target{Point: Point{224, 144}, HP: 500, MaxHP: 500, Boss: true}
	a := Attack{Weapon: weapons["firestaff"]}
	s := a.Fire(1, Point{100, 106}, Point{400, 110})
	hits, alive := s.Fly(1, []*Target{boss})
	if alive || len(hits) != 1 {
		t.Fatal(hits)
	}
	a.Hit(boss, nil, 0)
	if boss.Effects.Tick(499) != 0 || boss.Effects.Tick(1000) != 8 || boss.Effects.Burn != 1 {
		t.Fatal(boss)
	}
}
func TestCrossbow(t *testing.T) {
	for _, d := range []float64{30, 33} {
		a := Attack{Weapon: weapons["crossbow"]}
		s := a.Fire(1, Point{}, Point{400, 4})
		one := &Target{ID: 1, Point: Point{50, 4}, HP: 10}
		two := &Target{ID: 2, Point: Point{50 + d, 4}, HP: 10}
		hits, _ := s.Fly(1, []*Target{two, one})
		if hits[0].Target != one || (len(hits) == 2) != (d <= 32) {
			t.Fatal(hits)
		}
	}
}
func TestChainAndControl(t *testing.T) {
	a := Attack{Weapon: weapons["wogolstaff"], Rare: true}
	one := &Target{HP: 10}
	two := &Target{HP: 10}
	a.Hit(one, []*Target{one, two}, 0)
	if two.HP != 8 || two.Effects.Shock != 3 {
		t.Fatal(two)
	}
	a.Weapon = weapons["summonhorn"]
	a.Hit(one, nil, 10)
	if one.Effects.Fear != 1010 {
		t.Fatal(one)
	}
}
