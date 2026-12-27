// Package progression owns progression rules. Only persistence supplies State.
package progression

import (
	"broarena/internal/progression/attributes"
	"broarena/internal/progression/catalog"
	"broarena/internal/progression/conversion"
	"broarena/internal/progression/effects"
	"broarena/internal/progression/unlocks"
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"slices"
)

//go:embed tree.json
var tree []byte

//go:embed caps.json
var caps []byte

type State struct {
	Version      string   `json:"version"`
	Revision     int64    `json:"revision"`
	Level        int      `json:"level"`
	Points       int      `json:"points"`
	Learned      []string `json:"learned"`
	Achievements []string `json:"achievements"`
}
type Build struct {
	State
	Profession int                           `json:"profession_points"`
	Stats      map[attributes.StatID]float64 `json:"stats"`
	Unlocks    []string                      `json:"unlocks"`
	Fire       float64                       `json:"fire_fraction"`
}
type Service struct {
	graph       *catalog.Graph
	version     string
	mods        map[string][]attributes.Modifier
	conversions map[string][]conversion.DamageConversion
	registry    *unlocks.Registry
	caps        map[attributes.StatID]attributes.SoftCapConfig
	raw         json.RawMessage
}

func (s *Service) Catalog() json.RawMessage { return slices.Clone(s.raw) }
func (s *Service) Version() string          { return s.version }
func (b Build) Has(id string) bool          { return slices.Contains(b.Unlocks, id) }

var Game = func() *Service {
	s, err := New(tree, caps)
	if err != nil {
		panic(err)
	}
	return s
}()

func strict(data []byte, out any) error {
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if err := d.Decode(out); err != nil {
		return err
	}
	if d.Decode(new(any)) != io.EOF {
		return fmt.Errorf("trailing JSON")
	}
	return nil
}
func New(data, rules []byte) (*Service, error) {
	var c catalog.Catalog
	if err := strict(data, &c); err != nil {
		return nil, err
	}
	graph, err := catalog.NewGraph(c)
	if err != nil {
		return nil, err
	}
	s := &Service{graph: graph, version: c.Version, raw: bytes.Clone(data), mods: map[string][]attributes.Modifier{}, conversions: map[string][]conversion.DamageConversion{}}
	if err = strict(rules, &s.caps); err != nil {
		return nil, err
	}
	for stat := range s.caps {
		if _, ok := (attributes.AttributeSet{}).Get(attributes.AttributeID(stat)); !ok {
			return nil, fmt.Errorf("unknown cap %s", stat)
		}
	}
	var uc unlocks.UnlockCatalog
	defs := map[string]string{}
	var all []string
	for _, node := range c.Nodes {
		if node.Cost.Amount > 1000000 || (node.ID == c.StartNodeID) != (node.Cost.Amount == 0) {
			return nil, fmt.Errorf("invalid cost %s", node.ID)
		}
		if node.ID == c.StartNodeID && (len(node.Requirements.RequiredNodes) > 0 || len(node.Requirements.RequiredAchievements) > 0 || node.Requirements.MinCharacterLevel > 1) {
			return nil, fmt.Errorf("invalid root")
		}
		for _, a := range node.Requirements.RequiredAchievements {
			if a != "smith_done" {
				return nil, fmt.Errorf("unknown achievement %q", a)
			}
		}
		all = append(all, node.ID)
		numeric := node
		numeric.Effects = nil
		for _, e := range node.Effects {
			switch e.Operation {
			case catalog.EffectOperationUnlock:
				if e.Value != 0 || defs[e.Target] != "" && defs[e.Target] != e.Stat {
					return nil, fmt.Errorf("invalid unlock %s", e.Target)
				}
				if defs[e.Target] == "" {
					defs[e.Target] = e.Stat
					uc.Definitions = append(uc.Definitions, unlocks.UnlockDefinition{ID: e.Target, Category: unlocks.UnlockCategory(e.Stat), Name: e.Target})
				}
				uc.Grants = append(uc.Grants, unlocks.UnlockGrant{NodeID: node.ID, UnlockID: e.Target})
			case catalog.EffectOperationConversion:
				if e.Stat != "physical" || e.Target != "fire" {
					return nil, fmt.Errorf("unsupported combat conversion %s", node.ID)
				}
				s.conversions[node.ID] = append(s.conversions[node.ID], conversion.DamageConversion{ID: node.ID + ":" + e.ID, SourceID: node.ID, From: conversion.DamageType(e.Stat), To: conversion.DamageType(e.Target), Fraction: e.Value})
			default:
				numeric.Effects = append(numeric.Effects, e)
			}
		}
		if s.mods[node.ID], err = effects.ConvertNodeEffects(numeric); err != nil {
			return nil, err
		}
	}
	if s.registry, err = unlocks.NewRegistry(uc); err != nil {
		return nil, err
	}
	for _, n := range c.Nodes {
		if err = s.checkPath(n.ID, map[string]bool{}, map[string]string{}); err != nil {
			return nil, err
		}
	}
	if _, err = s.compute(State{Learned: all}); err != nil {
		return nil, err
	}
	return s, nil
}

// Reject cycles and mutually exclusive prerequisites at startup.
func (s *Service) checkPath(id string, stack map[string]bool, groups map[string]string) error {
	if stack[id] {
		return fmt.Errorf("requirement cycle at %s", id)
	}
	if _, ok := stack[id]; ok {
		return nil
	}
	stack[id] = true
	n, _ := s.graph.Node(id)
	for _, g := range n.ExclusionGroups {
		if other, ok := groups[g]; ok && other != id {
			return fmt.Errorf("contradictory requirements %s", g)
		}
		groups[g] = id
	}
	for _, dep := range n.Requirements.RequiredNodes {
		if err := s.checkPath(dep, stack, groups); err != nil {
			return err
		}
	}
	stack[id] = false
	return nil
}

func (s *Service) compute(st State) (Build, error) {
	var mods []attributes.Modifier
	var rules []conversion.DamageConversion
	ids := slices.Clone(st.Learned)
	slices.Sort(ids)
	for _, id := range ids {
		mods = append(mods, s.mods[id]...)
		rules = append(rules, s.conversions[id]...)
	}
	base := map[attributes.StatID]float64{"strength": 0, "dexterity": 0, "intelligence": 0, "health": 100, "defense": 0, "damage_factor": 1, "damage": 0, "reach": 0, "cooldown": 1}
	stats, err := attributes.NewCalculator().Calculate(attributes.CalculatorInput{BaseStats: base, Modifiers: mods, SoftCaps: s.caps})
	if err != nil {
		return Build{}, err
	}
	stats["magic"] = stats["intelligence"] * .5
	stats["health"] += 2 * stats["strength"]
	stats["damage"] += stats["strength"] * .5
	stats["cooldown"] *= 1 - min(.4, stats["dexterity"]*.01)
	for k, v := range stats {
		if v < 0 || v > 100000 || math.IsNaN(v) {
			return Build{}, fmt.Errorf("invalid stat %s", k)
		}
	}
	if stats["damage_factor"] <= 0 || stats["cooldown"] < .1 || stats["health"] < 1 {
		return Build{}, fmt.Errorf("invalid combat values")
	}
	result, err := conversion.NewEngine().Apply(conversion.ConversionInput{Damage: []conversion.DamageComponent{{OriginalType: "physical", CurrentType: "physical", Amount: 1}}, Conversions: rules})
	if err != nil {
		return Build{}, err
	}
	b := Build{State: st, Stats: stats, Unlocks: s.registry.UnlocksForNodes(ids).UnlockIDs}
	for _, part := range result.Components {
		if part.CurrentType == "fire" {
			b.Fire += part.Amount
		}
	}
	return b, nil
}
