package catalog

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

// Validate checks whether a progression catalog is structurally valid.
func Validate(c Catalog) error {
	var issues []string

	addIssue := func(format string, args ...any) {
		issues = append(issues, fmt.Sprintf(format, args...))
	}

	if strings.TrimSpace(c.Version) == "" {
		addIssue("catalog version must not be empty")
	}

	if strings.TrimSpace(c.StartNodeID) == "" {
		addIssue("catalog start node ID must not be empty")
	}

	if len(c.Nodes) == 0 {
		addIssue("catalog must contain at least one node")
		return fmt.Errorf("invalid progression catalog:\n- %s",
			strings.Join(issues, "\n- "))
	}

	nodes := make(map[string]Node, len(c.Nodes))

	// First pass: register nodes and detect duplicate IDs.
	for _, node := range c.Nodes {
		if strings.TrimSpace(node.ID) == "" {
			addIssue("node ID must not be empty")
			continue
		}

		if strings.TrimSpace(node.ID) != node.ID {
			addIssue("node %q has leading or trailing whitespace in its ID", node.ID)
			continue
		}

		if _, exists := nodes[node.ID]; exists {
			addIssue("duplicate node ID %q", node.ID)
			continue
		}

		nodes[node.ID] = node
	}

	if _, exists := nodes[c.StartNodeID]; !exists {
		addIssue("start node %q does not exist", c.StartNodeID)
	}

	// Second pass: validate individual nodes and their references.
	for _, node := range nodes {
		if strings.TrimSpace(node.Name) == "" {
			addIssue("node %q has an empty name", node.ID)
		}

		if !isValidNodeType(node.Type) {
			addIssue("node %q has invalid type %q", node.ID, node.Type)
		}

		if !isValidDomain(node.Domain) {
			addIssue("node %q has invalid domain %q", node.ID, node.Domain)
		}

		if !isValidCostResource(node.Cost.Resource) {
			addIssue("node %q has invalid cost resource %q",
				node.ID, node.Cost.Resource)
		}

		if node.Cost.Amount < 0 {
			addIssue("node %q cannot have a negative cost", node.ID)
		}

		if node.Requirements.MinCharacterLevel < 0 {
			addIssue("node %q has a negative minimum character level", node.ID)
		}

		if node.ID != c.StartNodeID &&
			len(node.Connections) == 0 {
			addIssue("node %q has no connections", node.ID)
		}

		seenConnections := make(map[string]struct{})

		for _, targetID := range node.Connections {
			if targetID == node.ID {
				addIssue("node %q cannot connect to itself", node.ID)
				continue
			}

			if _, duplicate := seenConnections[targetID]; duplicate {
				addIssue("node %q has duplicate connection to %q",
					node.ID, targetID)
				continue
			}

			seenConnections[targetID] = struct{}{}

			target, exists := nodes[targetID]
			if !exists {
				addIssue("node %q references missing connection %q",
					node.ID, targetID)
				continue
			}

			if !contains(target.Connections, node.ID) {
				addIssue("connection %q -> %q is not reciprocal",
					node.ID, targetID)
			}
		}

		seenRequirements := make(map[string]struct{})

		for _, requiredID := range node.Requirements.RequiredNodes {
			if requiredID == node.ID {
				addIssue("node %q cannot require itself", node.ID)
				continue
			}

			if _, duplicate := seenRequirements[requiredID]; duplicate {
				addIssue("node %q has duplicate requirement %q",
					node.ID, requiredID)
				continue
			}

			seenRequirements[requiredID] = struct{}{}

			if _, exists := nodes[requiredID]; !exists {
				addIssue("node %q requires missing node %q",
					node.ID, requiredID)
			}
		}

		seenExclusionGroups := make(map[string]struct{})

		for _, group := range node.ExclusionGroups {
			group = strings.TrimSpace(group)

			if group == "" {
				addIssue("node %q has an empty exclusion group", node.ID)
				continue
			}

			if _, duplicate := seenExclusionGroups[group]; duplicate {
				addIssue("node %q has duplicate exclusion group %q",
					node.ID, group)
				continue
			}

			seenExclusionGroups[group] = struct{}{}
		}

		seenEffects := make(map[string]struct{})

		for _, effect := range node.Effects {
			if strings.TrimSpace(effect.ID) == "" {
				addIssue("node %q contains an effect with an empty ID",
					node.ID)
			} else {
				if _, duplicate := seenEffects[effect.ID]; duplicate {
					addIssue("node %q has duplicate effect ID %q",
						node.ID, effect.ID)
				}

				seenEffects[effect.ID] = struct{}{}
			}

			if strings.TrimSpace(effect.Stat) == "" {
				addIssue("effect %q in node %q has an empty stat",
					effect.ID, node.ID)
			}

			if math.IsNaN(effect.Value) || math.IsInf(effect.Value, 0) {
				addIssue("effect %q in node %q has a non-finite value",
					effect.ID, node.ID)
			}

			if !isValidEffectOperation(effect.Operation) {
				addIssue("effect %q in node %q has invalid operation %q",
					effect.ID, node.ID, effect.Operation)
			}
		}
	}

	// Third pass: check whether every node can be reached from the start.
	if _, exists := nodes[c.StartNodeID]; exists {
		reachable := make(map[string]struct{})
		queue := []string{c.StartNodeID}
		reachable[c.StartNodeID] = struct{}{}

		for len(queue) > 0 {
			currentID := queue[0]
			queue = queue[1:]

			for _, targetID := range nodes[currentID].Connections {
				if _, exists := nodes[targetID]; !exists {
					continue
				}

				if _, visited := reachable[targetID]; visited {
					continue
				}

				reachable[targetID] = struct{}{}
				queue = append(queue, targetID)
			}
		}

		for id := range nodes {
			if _, exists := reachable[id]; !exists {
				addIssue("node %q is not reachable from the start node", id)
			}
		}
	}

	if len(issues) > 0 {
		sort.Strings(issues)

		return fmt.Errorf("invalid progression catalog:\n- %s",
			strings.Join(issues, "\n- "))
	}

	return nil
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}

	return false
}

func isValidNodeType(value NodeType) bool {
	switch value {
	case NodeTypeSmall,
		NodeTypeAdvanced,
		NodeTypeNotable,
		NodeTypeKeystone,
		NodeTypeMastery,
		NodeTypeUnique,
		NodeTypeUnlock:
		return true
	default:
		return false
	}
}

func isValidDomain(value Domain) bool {
	switch value {
	case DomainCombat,
		DomainDefense,
		DomainWeapon,
		DomainProfession,
		DomainUtility:
		return true
	default:
		return false
	}
}

func isValidCostResource(value CostResource) bool {
	switch value {
	case CostResourceCharacter, CostResourceProfession:
		return true
	default:
		return false
	}
}

func isValidEffectOperation(value EffectOperation) bool {
	switch value {
	case EffectOperationFlat,
		EffectOperationIncreased,
		EffectOperationMore,
		EffectOperationConversion,
		EffectOperationUnlock:
		return true
	default:
		return false
	}
}
