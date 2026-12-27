package progression

import (
	"broarena/internal/progression/catalog"
	"errors"
	"slices"
)

var ErrInvalid = errors.New("invalid progression")
var ErrDenied = errors.New("node unavailable")

// Rebuild by legal acquisition order, independent of persisted slice order.
// A reset keeps exactly the reachable subset whose prerequisites still hold.
func (s *Service) resolve(st State, prune bool) (Build, error) {
	if st.Version != s.version || st.Level < 1 || st.Level > 1000000 || st.Points < 0 || st.Points >= st.Level || st.Revision < 0 {
		return Build{}, ErrInvalid
	}
	root := s.graph.StartNodeID()
	seen := map[string]bool{}
	groups := map[string]bool{}
	var nodes []catalog.Node
	for _, id := range st.Learned {
		n, ok := s.graph.Node(id)
		if !ok || seen[id] {
			return Build{}, ErrInvalid
		}
		seen[id] = true
		for _, g := range n.ExclusionGroups {
			if groups[g] {
				return Build{}, ErrDenied
			}
			groups[g] = true
		}
		nodes = append(nodes, n)
	}
	if !seen[root] {
		return Build{}, ErrInvalid
	}
	live := map[string]bool{root: true}
	for {
		before := len(live)
		for _, n := range nodes {
			if live[n.ID] || n.Requirements.MinCharacterLevel > st.Level {
				continue
			}
			eligible := true
			for _, a := range n.Requirements.RequiredAchievements {
				if !slices.Contains(st.Achievements, a) {
					eligible = false
				}
			}
			for _, r := range n.Requirements.RequiredNodes {
				if !live[r] {
					eligible = false
				}
			}
			if eligible {
				for _, j := range n.Connections {
					if live[j] {
						live[n.ID] = true
						break
					}
				}
			}
		}
		if len(live) == before {
			break
		}
	}
	st.Learned = []string{}
	profession := st.Level / 3
	spent := 0
	for _, n := range nodes {
		if live[n.ID] {
			st.Learned = append(st.Learned, n.ID)
			if n.Cost.Resource == catalog.CostResourceProfession {
				profession -= n.Cost.Amount
			} else {
				spent += n.Cost.Amount
			}
		} else if !prune {
			return Build{}, ErrDenied
		} else if n.Cost.Resource == catalog.CostResourceCharacter {
			st.Points += n.Cost.Amount
		}
	}
	if spent+st.Points >= st.Level {
		return Build{}, ErrInvalid
	}
	if profession < 0 {
		return Build{}, ErrDenied
	}
	b, err := s.compute(st)
	b.Profession = profession
	return b, err
}
func (s *Service) Restore(st State) (Build, error) { return s.resolve(st, false) }
func (s *Service) Change(st State, op, id string) (Build, error) {
	if _, err := s.Restore(st); err != nil {
		return Build{}, err
	}
	node, ok := s.graph.Node(id)
	switch op {
	case "learn":
		if !ok || slices.Contains(st.Learned, id) {
			return Build{}, ErrDenied
		}
		if node.Cost.Resource == catalog.CostResourceCharacter {
			if st.Points < node.Cost.Amount {
				return Build{}, ErrDenied
			}
			st.Points -= node.Cost.Amount
		}
		st.Learned = append(slices.Clone(st.Learned), id)
	case "reset", "reset-all":
		if op == "reset-all" {
			if id != "" || len(st.Learned) == 1 {
				return Build{}, ErrDenied
			}
		} else if !ok || id == s.graph.StartNodeID() || !slices.Contains(st.Learned, id) {
			return Build{}, ErrDenied
		}
		st.Learned = slices.DeleteFunc(slices.Clone(st.Learned), func(k string) bool {
			if k == s.graph.StartNodeID() || op == "reset" && k != id {
				return false
			}
			n, _ := s.graph.Node(k)
			if n.Cost.Resource == catalog.CostResourceCharacter {
				st.Points += n.Cost.Amount
			}
			return true
		})
	default:
		return Build{}, ErrInvalid
	}
	st.Revision++
	return s.resolve(st, op == "reset")
}
