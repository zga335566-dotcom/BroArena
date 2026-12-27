package conversion

import (
	"fmt"
	"math"
	"sort"
)

const conversionTolerance = 1e-9

// Engine applies deterministic damage conversion rules.
type Engine struct{}

// NewEngine creates a damage conversion engine.
func NewEngine() *Engine {
	return &Engine{}
}

// Apply validates and applies conversion rules.
//
// Lower priorities are processed first.
// Components created at one priority may participate
// in conversions at subsequent priorities.
//
// Input slices are never modified.
func (e *Engine) Apply(
	input ConversionInput,
) (ConversionResult, error) {
	if e == nil {
		return ConversionResult{}, fmt.Errorf(
			"conversion engine must not be nil",
		)
	}

	if err := validateInput(input); err != nil {
		return ConversionResult{}, err
	}

	conversions := append(
		[]DamageConversion(nil),
		input.Conversions...,
	)

	sort.Slice(conversions, func(i, j int) bool {
		if conversions[i].Priority != conversions[j].Priority {
			return conversions[i].Priority < conversions[j].Priority
		}

		return conversions[i].ID < conversions[j].ID
	})

	if err := validateConversionGraph(conversions); err != nil {
		return ConversionResult{}, err
	}

	if err := validatePriorityFractions(conversions); err != nil {
		return ConversionResult{}, err
	}

	components := append(
		[]DamageComponent(nil),
		input.Damage...,
	)

	for start := 0; start < len(conversions); {
		end := start + 1

		for end < len(conversions) &&
			conversions[end].Priority == conversions[start].Priority {
			end++
		}

		components = applyPriority(
			components,
			conversions[start:end],
		)

		start = end
	}

	return ConversionResult{
		Components: components,
	}, nil
}

func validateInput(input ConversionInput) error {
	for i, component := range input.Damage {
		if !isValidDamageType(component.OriginalType) {
			return fmt.Errorf(
				"damage component %d has invalid original type %q",
				i,
				component.OriginalType,
			)
		}

		if !isValidDamageType(component.CurrentType) {
			return fmt.Errorf(
				"damage component %d has invalid current type %q",
				i,
				component.CurrentType,
			)
		}

		if !isFinite(component.Amount) || component.Amount < 0 {
			return fmt.Errorf(
				"damage component %d has an invalid amount",
				i,
			)
		}
	}

	seenIDs := make(map[string]struct{}, len(input.Conversions))

	for i, conversion := range input.Conversions {
		if conversion.ID == "" {
			return fmt.Errorf(
				"conversion %d has an empty ID",
				i,
			)
		}

		if conversion.SourceID == "" {
			return fmt.Errorf(
				"conversion %q has an empty source ID",
				conversion.ID,
			)
		}

		if _, exists := seenIDs[conversion.ID]; exists {
			return fmt.Errorf(
				"duplicate conversion ID %q",
				conversion.ID,
			)
		}

		seenIDs[conversion.ID] = struct{}{}

		if !isValidDamageType(conversion.From) ||
			!isValidDamageType(conversion.To) {
			return fmt.Errorf(
				"conversion %q contains an invalid damage type",
				conversion.ID,
			)
		}

		if conversion.From == conversion.To {
			return fmt.Errorf(
				"conversion %q cannot convert a damage type into itself",
				conversion.ID,
			)
		}

		if !isFinite(conversion.Fraction) ||
			conversion.Fraction < 0 ||
			conversion.Fraction > 1 {
			return fmt.Errorf(
				"conversion %q fraction must be between 0 and 1",
				conversion.ID,
			)
		}
	}

	return nil
}

// validatePriorityFractions ensures that conversions from the same
// damage type at one priority do not collectively exceed 100%.
func validatePriorityFractions(
	conversions []DamageConversion,
) error {
	type prioritySource struct {
		priority int
		source   DamageType
	}

	totals := make(map[prioritySource]float64)

	for _, conversion := range conversions {
		key := prioritySource{
			priority: conversion.Priority,
			source:   conversion.From,
		}

		totals[key] += conversion.Fraction

		if totals[key] > 1+conversionTolerance {
			return fmt.Errorf(
				"conversion fractions from %q at priority %d exceed 100%%",
				conversion.From,
				conversion.Priority,
			)
		}
	}

	return nil
}

// applyPriority applies all conversions belonging to one priority.
//
// Every rule reads the components that existed before this priority.
// Newly created components become eligible only at later priorities.
func applyPriority(
	components []DamageComponent,
	conversions []DamageConversion,
) []DamageComponent {
	bySource := make(map[DamageType][]DamageConversion)

	for _, conversion := range conversions {
		bySource[conversion.From] = append(
			bySource[conversion.From],
			conversion,
		)
	}

	result := make([]DamageComponent, 0, len(components)+len(conversions))

	for _, component := range components {
		rules := bySource[component.CurrentType]

		if len(rules) == 0 {
			result = append(result, component)
			continue
		}

		remaining := component.Amount

		for _, rule := range rules {
			convertedAmount := component.Amount * rule.Fraction

			if convertedAmount <= 0 {
				continue
			}

			result = append(result, DamageComponent{
				OriginalType: component.OriginalType,
				CurrentType:  rule.To,
				Amount:       convertedAmount,
			})

			remaining -= convertedAmount
		}

		if remaining > 0 {
			result = append(result, DamageComponent{
				OriginalType: component.OriginalType,
				CurrentType:  component.CurrentType,
				Amount:       remaining,
			})
		}
	}

	return result
}

// validateConversionGraph rejects cycles in the configured
// conversion graph.
func validateConversionGraph(
	conversions []DamageConversion,
) error {
	graph := make(map[DamageType][]DamageType)

	for _, conversion := range conversions {
		if conversion.Fraction == 0 {
			continue
		}

		graph[conversion.From] = append(
			graph[conversion.From],
			conversion.To,
		)
	}

	const (
		stateUnvisited = iota
		stateVisiting
		stateVisited
	)

	states := make(map[DamageType]int)

	var visit func(DamageType) error

	visit = func(current DamageType) error {
		switch states[current] {
		case stateVisiting:
			return fmt.Errorf(
				"cyclic damage conversion detected at %q",
				current,
			)
		case stateVisited:
			return nil
		}

		states[current] = stateVisiting

		for _, neighbor := range graph[current] {
			if err := visit(neighbor); err != nil {
				return err
			}
		}

		states[current] = stateVisited

		return nil
	}

	for damageType := range graph {
		if err := visit(damageType); err != nil {
			return err
		}
	}

	return nil
}

func isFinite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

func isValidDamageType(damageType DamageType) bool {
	switch damageType {
	case DamageTypePhysical,
		DamageTypeFire,
		DamageTypeCold,
		DamageTypeLightning,
		DamageTypePoison,
		DamageTypeArcane:
		return true
	default:
		return false
	}
}
