package attributes

import (
	"fmt"
	"math"
)

// StatID uniquely identifies a numerical character statistic.
//
// Examples: physical_damage, maximum_health, attack_speed.
type StatID string

// ModifierOperation identifies how a modifier affects a statistic.
type ModifierOperation string

const (
	ModifierOperationFlat      ModifierOperation = "flat"
	ModifierOperationIncreased ModifierOperation = "increased"
	ModifierOperationMore      ModifierOperation = "more"
)

// Modifier represents one numerical modification from any game system.
type Modifier struct {
	ID        string
	SourceID  string
	Stat      StatID
	Operation ModifierOperation
	Value     float64
}

// CalculatorInput contains all data required for one calculation.
type CalculatorInput struct {
	BaseStats map[StatID]float64
	Modifiers []Modifier
	SoftCaps  map[StatID]SoftCapConfig
}

// Calculator calculates final character statistics.
type Calculator struct{}

// NewCalculator creates a stat calculator.
func NewCalculator() *Calculator {
	return &Calculator{}
}

// Calculate aggregates all modifiers and returns final statistics.
//
// Calculation order:
// 1. Base value + Flat modifiers.
// 2. Apply the configured soft cap, if present.
// 3. Apply the sum of Increased modifiers.
// 4. Apply More modifiers multiplicatively.
//
// Input maps and slices are never modified.
func (c *Calculator) Calculate(
	input CalculatorInput,
) (map[StatID]float64, error) {
	if c == nil {
		return nil, fmt.Errorf("calculator must not be nil")
	}

	// Modifier IDs must be unique within one calculation.
	modifierIDs := make(map[string]struct{}, len(input.Modifiers))

	for _, modifier := range input.Modifiers {
		if modifier.ID == "" {
			continue
		}

		if _, exists := modifierIDs[modifier.ID]; exists {
			return nil, fmt.Errorf(
				"duplicate modifier ID %q",
				modifier.ID,
			)
		}

		modifierIDs[modifier.ID] = struct{}{}
	}

	flat := make(map[StatID]float64)
	increased := make(map[StatID]float64)
	more := make(map[StatID][]float64)

	for stat, value := range input.BaseStats {
		if stat == "" {
			return nil, fmt.Errorf("base statistic ID must not be empty")
		}

		if err := validateFinite(
			value,
			"base statistic "+string(stat),
		); err != nil {
			return nil, err
		}
	}

	for index, modifier := range input.Modifiers {
		if modifier.ID == "" {
			return nil, fmt.Errorf(
				"modifier %d has an empty ID",
				index,
			)
		}

		if modifier.Stat == "" {
			return nil, fmt.Errorf(
				"modifier %q has an empty statistic ID",
				modifier.ID,
			)
		}

		if err := validateFinite(
			modifier.Value,
			"modifier "+modifier.ID,
		); err != nil {
			return nil, err
		}

		switch modifier.Operation {
		case ModifierOperationFlat:
			flat[modifier.Stat] += modifier.Value

		case ModifierOperationIncreased:
			increased[modifier.Stat] += modifier.Value

		case ModifierOperationMore:
			if modifier.Value <= -1 {
				return nil, fmt.Errorf(
					"modifier %q has an invalid More value: %v",
					modifier.ID,
					modifier.Value,
				)
			}

			more[modifier.Stat] = append(
				more[modifier.Stat],
				modifier.Value,
			)

		default:
			return nil, fmt.Errorf(
				"modifier %q has unsupported operation %q",
				modifier.ID,
				modifier.Operation,
			)
		}
	}

	result := make(map[StatID]float64, len(input.BaseStats))

	for stat, baseValue := range input.BaseStats {
		value := baseValue + flat[stat]

		if err := validateFinite(
			value,
			"flat result for "+string(stat),
		); err != nil {
			return nil, err
		}

		if config, exists := input.SoftCaps[stat]; exists {
			effectiveValue, err := ApplySoftCap(value, config)
			if err != nil {
				return nil, fmt.Errorf(
					"cannot apply soft cap to %q: %w",
					stat,
					err,
				)
			}

			value = effectiveValue
		}

		increasedMultiplier := 1 + increased[stat]

		if math.IsNaN(increasedMultiplier) ||
			math.IsInf(increasedMultiplier, 0) {
			return nil, fmt.Errorf(
				"combined Increased multiplier for %q must be finite",
				stat,
			)
		}

		if increasedMultiplier < 0 {
			return nil, fmt.Errorf(
				"combined Increased multiplier for %q cannot be negative",
				stat,
			)
		}

		value *= increasedMultiplier

		for _, bonus := range more[stat] {
			value *= 1 + bonus

			if err := validateFinite(
				value,
				"More calculation for "+string(stat),
			); err != nil {
				return nil, err
			}
		}

		if err := validateFinite(
			value,
			"final statistic "+string(stat),
		); err != nil {
			return nil, err
		}

		result[stat] = value
	}

	for stat := range flat {
		if _, exists := input.BaseStats[stat]; !exists {
			return nil, fmt.Errorf(
				"modifier references unknown statistic %q",
				stat,
			)
		}
	}

	for stat := range increased {
		if _, exists := input.BaseStats[stat]; !exists {
			return nil, fmt.Errorf(
				"modifier references unknown statistic %q",
				stat,
			)
		}
	}

	for stat := range more {
		if _, exists := input.BaseStats[stat]; !exists {
			return nil, fmt.Errorf(
				"modifier references unknown statistic %q",
				stat,
			)
		}
	}

	return result, nil
}

// validateFinite rejects NaN and infinite calculation values.
func validateFinite(value float64, name string) error {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return fmt.Errorf("%s must be finite", name)
	}

	return nil
}
