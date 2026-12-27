package conversion

import (
	"math"
	"reflect"
	"strings"
	"testing"
)

func TestEngineAppliesSimpleConversion(t *testing.T) {
	input := ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.30,
			},
		},
	}

	result, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	assertDamage(t, result, map[DamageType]float64{
		DamageTypePhysical: 70,
		DamageTypeFire:     30,
	})
}

func TestEngineAppliesConversionChain(t *testing.T) {
	input := ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.50,
				Priority: 1,
			},
			{
				ID:       "fire-to-cold",
				SourceID: "node-cold",
				From:     DamageTypeFire,
				To:       DamageTypeCold,
				Fraction: 0.50,
				Priority: 2,
			},
		},
	}

	result, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	assertDamage(t, result, map[DamageType]float64{
		DamageTypePhysical: 50,
		DamageTypeFire:     25,
		DamageTypeCold:     25,
	})

	for _, component := range result.Components {
		if component.OriginalType != DamageTypePhysical {
			t.Errorf(
				"expected original type physical, got %q",
				component.OriginalType,
			)
		}
	}
}

func TestEngineDistributesParallelConversions(t *testing.T) {
	input := ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.30,
			},
			{
				ID:       "physical-to-cold",
				SourceID: "node-cold",
				From:     DamageTypePhysical,
				To:       DamageTypeCold,
				Fraction: 0.20,
			},
		},
	}

	result, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	assertDamage(t, result, map[DamageType]float64{
		DamageTypePhysical: 50,
		DamageTypeFire:     30,
		DamageTypeCold:     20,
	})
}

func TestEngineRejectsConversionAboveOneHundredPercent(t *testing.T) {
	input := ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.70,
				Priority: 1,
			},
			{
				ID:       "physical-to-cold",
				SourceID: "node-cold",
				From:     DamageTypePhysical,
				To:       DamageTypeCold,
				Fraction: 0.40,
				Priority: 1,
			},
		},
	}

	_, err := NewEngine().Apply(input)

	if err == nil {
		t.Fatal("expected an error when conversions exceed 100%")
	}
}

func TestEngineRejectsCycles(t *testing.T) {
	input := ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.50,
			},
			{
				ID:       "fire-to-physical",
				SourceID: "node-physical",
				From:     DamageTypeFire,
				To:       DamageTypePhysical,
				Fraction: 0.50,
			},
		},
	}

	_, err := NewEngine().Apply(input)

	if err == nil {
		t.Fatal("expected an error for cyclic conversions")
	}

	if !strings.Contains(err.Error(), "cyclic") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEngineRejectsInvalidFractions(t *testing.T) {
	values := []struct {
		name     string
		fraction float64
	}{
		{name: "negative", fraction: -0.1},
		{name: "above one", fraction: 1.1},
		{name: "NaN", fraction: math.NaN()},
		{name: "positive infinity", fraction: math.Inf(1)},
	}

	for _, test := range values {
		t.Run(test.name, func(t *testing.T) {
			input := validConversionInput()
			input.Conversions[0].Fraction = test.fraction

			_, err := NewEngine().Apply(input)

			if err == nil {
				t.Fatal("expected an error for invalid fraction")
			}
		})
	}
}

func TestEngineRejectsDuplicateIDs(t *testing.T) {
	input := validConversionInput()

	input.Conversions = append(
		input.Conversions,
		input.Conversions[0],
	)

	_, err := NewEngine().Apply(input)

	if err == nil {
		t.Fatal("expected an error for duplicate IDs")
	}
}

func TestEngineRejectsInvalidDamage(t *testing.T) {
	values := []struct {
		name   string
		amount float64
	}{
		{name: "negative", amount: -1},
		{name: "NaN", amount: math.NaN()},
		{name: "infinity", amount: math.Inf(1)},
	}

	for _, test := range values {
		t.Run(test.name, func(t *testing.T) {
			input := validConversionInput()
			input.Damage[0].Amount = test.amount

			_, err := NewEngine().Apply(input)

			if err == nil {
				t.Fatal("expected an error for invalid damage")
			}
		})
	}
}

func TestEnginePreservesTotalDamage(t *testing.T) {
	input := validConversionInput()

	input.Conversions = []DamageConversion{
		{
			ID:       "physical-to-fire",
			SourceID: "node-fire",
			From:     DamageTypePhysical,
			To:       DamageTypeFire,
			Fraction: 0.40,
			Priority: 1,
		},
		{
			ID:       "fire-to-cold",
			SourceID: "node-cold",
			From:     DamageTypeFire,
			To:       DamageTypeCold,
			Fraction: 0.50,
			Priority: 2,
		},
	}

	result, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	total := 0.0

	for _, component := range result.Components {
		total += component.Amount
	}

	if math.Abs(total-100) > conversionTolerance {
		t.Fatalf("expected total damage 100, got %v", total)
	}
}

func TestEngineDoesNotModifyInput(t *testing.T) {
	input := validConversionInput()

	original := ConversionInput{
		Damage: append([]DamageComponent(nil), input.Damage...),
		Conversions: append(
			[]DamageConversion(nil),
			input.Conversions...,
		),
	}

	_, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(input, original) {
		t.Fatal("Apply modified its input")
	}
}

func TestEngineIsDeterministic(t *testing.T) {
	input := validConversionInput()

	input.Conversions = []DamageConversion{
		{
			ID:       "z-fire",
			SourceID: "node-fire",
			From:     DamageTypePhysical,
			To:       DamageTypeFire,
			Fraction: 0.30,
		},
		{
			ID:       "a-cold",
			SourceID: "node-cold",
			From:     DamageTypePhysical,
			To:       DamageTypeCold,
			Fraction: 0.20,
		},
	}

	first, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	second, err := NewEngine().Apply(input)
	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(first, second) {
		t.Fatal("conversion results are not deterministic")
	}
}

func validConversionInput() ConversionInput {
	return ConversionInput{
		Damage: []DamageComponent{
			{
				OriginalType: DamageTypePhysical,
				CurrentType:  DamageTypePhysical,
				Amount:       100,
			},
		},
		Conversions: []DamageConversion{
			{
				ID:       "physical-to-fire",
				SourceID: "node-fire",
				From:     DamageTypePhysical,
				To:       DamageTypeFire,
				Fraction: 0.25,
			},
		},
	}
}

func assertDamage(
	t *testing.T,
	result ConversionResult,
	expected map[DamageType]float64,
) {
	t.Helper()

	actual := make(map[DamageType]float64)

	for _, component := range result.Components {
		actual[component.CurrentType] += component.Amount
	}

	if len(actual) != len(expected) {
		t.Fatalf(
			"expected %d damage types, got %d: %v",
			len(expected),
			len(actual),
			actual,
		)
	}

	for damageType, expectedAmount := range expected {
		actualAmount, exists := actual[damageType]

		if !exists {
			t.Errorf("missing damage type %q", damageType)
			continue
		}

		if math.Abs(actualAmount-expectedAmount) > conversionTolerance {
			t.Errorf(
				"%s: expected %v, got %v",
				damageType,
				expectedAmount,
				actualAmount,
			)
		}
	}
}
