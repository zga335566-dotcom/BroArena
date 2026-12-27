package attributes

import (
	"fmt"
	"math"
	"sort"
)

// ApplySoftCap calculates the effective value using the configured model.
//
// The input value is never modified.
// Negative values are rejected because primary attributes cannot be negative.
func ApplySoftCap(value float64, config SoftCapConfig) (float64, error) {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, fmt.Errorf("attribute value must be finite")
	}

	if value < 0 {
		return 0, fmt.Errorf("attribute value cannot be negative")
	}

	switch config.Model {
	case SoftCapModelNone:
		return value, nil

	case SoftCapModelTiers:
		return applyTierSoftCap(value, config.Tiers)

	case SoftCapModelSmooth:
		if config.Smooth == nil {
			return 0, fmt.Errorf("smooth soft cap configuration is required")
		}

		return applySmoothSoftCap(value, *config.Smooth)

	default:
		return 0, fmt.Errorf("unsupported soft cap model %q", config.Model)
	}
}

// applyTierSoftCap applies efficiency multipliers to individual value ranges.
func applyTierSoftCap(value float64, tiers []SoftCapTier) (float64, error) {
	if len(tiers) == 0 {
		return 0, fmt.Errorf("at least one soft cap tier is required")
	}

	sortedTiers := append([]SoftCapTier(nil), tiers...)

	sort.Slice(sortedTiers, func(i, j int) bool {
		return sortedTiers[i].StartAt < sortedTiers[j].StartAt
	})

	if sortedTiers[0].StartAt != 0 {
		return 0, fmt.Errorf("the first soft cap tier must start at zero")
	}

	var effectiveValue float64

	for i, tier := range sortedTiers {
		if math.IsNaN(tier.StartAt) || math.IsInf(tier.StartAt, 0) {
			return 0, fmt.Errorf("tier %d has a non-finite start value", i)
		}

		if math.IsNaN(tier.Efficiency) || math.IsInf(tier.Efficiency, 0) {
			return 0, fmt.Errorf("tier %d has a non-finite efficiency", i)
		}

		if tier.StartAt < 0 {
			return 0, fmt.Errorf("tier %d has a negative start value", i)
		}

		if tier.Efficiency < 0 || tier.Efficiency > 1 {
			return 0, fmt.Errorf("tier %d efficiency must be between 0 and 1", i)
		}

		if i > 0 && tier.StartAt == sortedTiers[i-1].StartAt {
			return 0, fmt.Errorf("duplicate soft cap tier boundary %v", tier.StartAt)
		}
	}

	for i, tier := range sortedTiers {
		if value <= tier.StartAt {
			break
		}

		end := value

		if i+1 < len(sortedTiers) && sortedTiers[i+1].StartAt < end {
			end = sortedTiers[i+1].StartAt
		}

		width := end - tier.StartAt

		if width > 0 {
			effectiveValue += width * tier.Efficiency
		}

		if end == value {
			break
		}
	}

	if math.IsNaN(effectiveValue) || math.IsInf(effectiveValue, 0) {
		return 0, fmt.Errorf("soft cap calculation produced a non-finite result")
	}

	return effectiveValue, nil
}

// applySmoothSoftCap applies a continuous diminishing-return curve.
func applySmoothSoftCap(
	value float64,
	config SmoothSoftCapConfig,
) (float64, error) {
	if math.IsNaN(config.Scale) || math.IsInf(config.Scale, 0) {
		return 0, fmt.Errorf("smooth soft cap scale must be finite")
	}

	if config.Scale <= 0 {
		return 0, fmt.Errorf("smooth soft cap scale must be greater than zero")
	}

	result := value / (1 + value/config.Scale)

	if math.IsNaN(result) || math.IsInf(result, 0) {
		return 0, fmt.Errorf("smooth soft cap calculation produced a non-finite result")
	}

	return result, nil
}
