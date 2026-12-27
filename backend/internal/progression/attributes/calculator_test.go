package attributes

import (
	"math"
	"testing"
)

func TestCalculatorCombinesModifiers(t *testing.T) {
	calculator := NewCalculator()

	input := CalculatorInput{
		BaseStats: map[StatID]float64{
			"physical_damage": 100,
		},
		Modifiers: []Modifier{
			{
				ID:        "tree-flat",
				SourceID:  "progression",
				Stat:      "physical_damage",
				Operation: ModifierOperationFlat,
				Value:     10,
			},
			{
				ID:        "equipment-flat",
				SourceID:  "weapon-001",
				Stat:      "physical_damage",
				Operation: ModifierOperationFlat,
				Value:     20,
			},
			{
				ID:        "tree-increased",
				SourceID:  "progression",
				Stat:      "physical_damage",
				Operation: ModifierOperationIncreased,
				Value:     0.20,
			},
			{
				ID:        "equipment-increased",
				SourceID:  "weapon-001",
				Stat:      "physical_damage",
				Operation: ModifierOperationIncreased,
				Value:     0.15,
			},
			{
				ID:        "specialization-more",
				SourceID:  "specialization",
				Stat:      "physical_damage",
				Operation: ModifierOperationMore,
				Value:     0.25,
			},
		},
	}

	result, err := calculator.Calculate(input)
	if err != nil {
		t.Fatal(err)
	}

	expected := 219.375

	if math.Abs(result["physical_damage"]-expected) > 0.000001 {
		t.Fatalf(
			"expected %v, got %v",
			expected,
			result["physical_damage"],
		)
	}
}

func TestCalculatorAppliesSoftCapBeforeModifiers(t *testing.T) {
	calculator := NewCalculator()

	input := CalculatorInput{
		BaseStats: map[StatID]float64{
			"strength": 150,
		},
		Modifiers: []Modifier{
			{
				ID:        "strength-bonus",
				Stat:      "strength",
				Operation: ModifierOperationIncreased,
				Value:     0.20,
			},
		},
		SoftCaps: map[StatID]SoftCapConfig{
			"strength": {
				Model: SoftCapModelTiers,
				Tiers: []SoftCapTier{
					{StartAt: 0, Efficiency: 1},
					{StartAt: 100, Efficiency: 0.5},
				},
			},
		},
	}

	result, err := calculator.Calculate(input)
	if err != nil {
		t.Fatal(err)
	}

	// Effective strength: 100 + 50 * 0.5 = 125.
	// Increased: 125 * 1.2 = 150.
	expected := 150.0

	if math.Abs(result["strength"]-expected) > 0.000001 {
		t.Fatalf("expected %v, got %v", expected, result["strength"])
	}
}

func TestCalculatorRejectsUnknownStatistic(t *testing.T) {
	calculator := NewCalculator()

	_, err := calculator.Calculate(CalculatorInput{
		BaseStats: map[StatID]float64{
			"strength": 100,
		},
		Modifiers: []Modifier{
			{
				ID:        "invalid",
				Stat:      "unknown_stat",
				Operation: ModifierOperationFlat,
				Value:     10,
			},
		},
	})

	if err == nil {
		t.Fatal("expected an error for an unknown statistic")
	}
}

func TestCalculatorRejectsInvalidModifier(t *testing.T) {
	tests := []struct {
		name     string
		modifier Modifier
	}{
		{
			name: "empty ID",
			modifier: Modifier{
				Stat:      "strength",
				Operation: ModifierOperationFlat,
				Value:     10,
			},
		},
		{
			name: "empty statistic",
			modifier: Modifier{
				ID:        "test",
				Operation: ModifierOperationFlat,
				Value:     10,
			},
		},
		{
			name: "unsupported operation",
			modifier: Modifier{
				ID:        "test",
				Stat:      "strength",
				Operation: "invalid",
				Value:     10,
			},
		},
		{
			name: "invalid More multiplier",
			modifier: Modifier{
				ID:        "test",
				Stat:      "strength",
				Operation: ModifierOperationMore,
				Value:     -1,
			},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := NewCalculator().Calculate(CalculatorInput{
				BaseStats: map[StatID]float64{
					"strength": 100,
				},
				Modifiers: []Modifier{test.modifier},
			})

			if err == nil {
				t.Fatal("expected an error for invalid modifier")
			}
		})
	}
}

func TestCalculatorRejectsNonFiniteValues(t *testing.T) {
	values := []float64{
		math.NaN(),
		math.Inf(1),
		math.Inf(-1),
	}

	for _, value := range values {
		_, err := NewCalculator().Calculate(CalculatorInput{
			BaseStats: map[StatID]float64{
				"strength": value,
			},
		})

		if err == nil {
			t.Fatalf("expected an error for non-finite value %v", value)
		}
	}
}

func TestCalculatorDoesNotModifyInput(t *testing.T) {
	modifiers := []Modifier{
		{
			ID:        "bonus",
			Stat:      "strength",
			Operation: ModifierOperationFlat,
			Value:     10,
		},
	}

	input := CalculatorInput{
		BaseStats: map[StatID]float64{
			"strength": 100,
		},
		Modifiers: modifiers,
	}

	_, err := NewCalculator().Calculate(input)
	if err != nil {
		t.Fatal(err)
	}

	if input.BaseStats["strength"] != 100 {
		t.Fatal("calculator modified base statistics")
	}

	if len(input.Modifiers) != 1 || input.Modifiers[0].Value != 10 {
		t.Fatal("calculator modified input modifiers")
	}
}

func TestCalculatorRejectsDuplicateModifierIDs(t *testing.T) {
	input := CalculatorInput{
		BaseStats: map[StatID]float64{
			"strength": 100,
		},
		Modifiers: []Modifier{
			{
				ID:        "same-bonus",
				Stat:      "strength",
				Operation: ModifierOperationFlat,
				Value:     10,
			},
			{
				ID:        "same-bonus",
				Stat:      "strength",
				Operation: ModifierOperationFlat,
				Value:     20,
			},
		},
	}

	_, err := NewCalculator().Calculate(input)

	if err == nil {
		t.Fatal("expected an error for duplicate modifier IDs")
	}
}
