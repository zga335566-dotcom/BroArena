package effects

import (
	"fmt"

	"broarena/internal/progression/attributes"
	"broarena/internal/progression/catalog"
)

// ConvertNodeEffects converts numeric effects from a progression node
// into modifiers understood by the attributes calculator.
//
// Non-numeric effects are not silently discarded.
// Unsupported operations return an explicit error.
func ConvertNodeEffects(
	node catalog.Node,
) ([]attributes.Modifier, error) {
	if node.ID == "" {
		return nil, fmt.Errorf("progression node ID must not be empty")
	}

	modifiers := make([]attributes.Modifier, 0, len(node.Effects))

	seenIDs := make(map[string]struct{}, len(node.Effects))

	for index, effect := range node.Effects {
		if effect.ID == "" {
			return nil, fmt.Errorf(
				"node %q effect %d has an empty ID",
				node.ID,
				index,
			)
		}

		if effect.Stat == "" {
			return nil, fmt.Errorf(
				"node %q effect %q has an empty stat",
				node.ID,
				effect.ID,
			)
		}

		if _, exists := seenIDs[effect.ID]; exists {
			return nil, fmt.Errorf(
				"node %q contains duplicate effect ID %q",
				node.ID,
				effect.ID,
			)
		}

		seenIDs[effect.ID] = struct{}{}

		// Target-specific effects require a separate resolution stage.
		if effect.Target != "" {
			return nil, fmt.Errorf(
				"node %q effect %q uses unsupported target %q",
				node.ID,
				effect.ID,
				effect.Target,
			)
		}

		modifier := attributes.Modifier{
			ID:       node.ID + ":" + effect.ID,
			SourceID: node.ID,
			Stat:     attributes.StatID(effect.Stat),
			Value:    effect.Value,
		}

		switch effect.Operation {
		case catalog.EffectOperationFlat:
			modifier.Operation = attributes.ModifierOperationFlat

		case catalog.EffectOperationIncreased:
			modifier.Operation = attributes.ModifierOperationIncreased

		case catalog.EffectOperationMore:
			modifier.Operation = attributes.ModifierOperationMore

		default:
			return nil, fmt.Errorf(
				"node %q effect %q uses unsupported operation %q",
				node.ID,
				effect.ID,
				effect.Operation,
			)
		}

		modifiers = append(modifiers, modifier)
	}

	return modifiers, nil
}
