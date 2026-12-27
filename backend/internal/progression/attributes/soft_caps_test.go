package attributes

import (
	"math"
	"testing"
)

func TestApplySoftCapNone(t *testing.T) {
	result, err := ApplySoftCap(100, SoftCapConfig{
		Model: SoftCapModelNone,
	})
	if err != nil {
		t.Fatal(err)
	}

	if result != 100 {
		t.Fatalf("expected 100, got %v", result)
	}
}

func TestApplyTierSoftCap(t *testing.T) {
	config := SoftCapConfig{
		Model: SoftCapModelTiers,
		Tiers: []SoftCapTier{
			{StartAt: 0, Efficiency: 1},
			{StartAt: 100, Efficiency: 0.75},
			{StartAt: 200, Efficiency: 0.5},
			{StartAt: 300, Efficiency: 0.25},
		},
	}

	tests := []struct {
		name     string
		value    float64
		expected float64
	}{
		{name: "zero", value: 0, expected: 0},
		{name: "first tier", value: 50, expected: 50},
		{name: "second tier", value: 150, expected: 137.5},
		{name: "third tier", value: 250, expected: 200},
		{name: "fourth tier", value: 350, expected: 237.5},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			result, err := ApplySoftCap(test.value, config)
			if err != nil {
				t.Fatal(err)
			}

			if math.Abs(result-test.expected) > 0.000001 {
				t.Fatalf("expected %v, got %v", test.expected, result)
			}
		})
	}
}

func TestTierSoftCapDoesNotModifyConfiguration(t *testing.T) {
	tiers := []SoftCapTier{
		{StartAt: 200, Efficiency: 0.5},
		{StartAt: 0, Efficiency: 1},
		{StartAt: 100, Efficiency: 0.75},
	}

	original := append([]SoftCapTier(nil), tiers...)

	_, err := ApplySoftCap(250, SoftCapConfig{
		Model: SoftCapModelTiers,
		Tiers: tiers,
	})
	if err != nil {
		t.Fatal(err)
	}

	for i := range tiers {
		if tiers[i] != original[i] {
			t.Fatal("soft cap calculation modified the original configuration")
		}
	}
}

func TestApplySmoothSoftCap(t *testing.T) {
	result, err := ApplySoftCap(100, SoftCapConfig{
		Model: SoftCapModelSmooth,
		Smooth: &SmoothSoftCapConfig{
			Scale: 200,
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	expected := 100.0 / 1.5

	if math.Abs(result-expected) > 0.000001 {
		t.Fatalf("expected %v, got %v", expected, result)
	}
}

func TestApplySoftCapRejectsInvalidValues(t *testing.T) {
	tests := []struct {
		name  string
		value float64
	}{
		{name: "negative", value: -1},
		{name: "NaN", value: math.NaN()},
		{name: "positive infinity", value: math.Inf(1)},
		{name: "negative infinity", value: math.Inf(-1)},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := ApplySoftCap(test.value, SoftCapConfig{
				Model: SoftCapModelNone,
			})

			if err == nil {
				t.Fatal("expected an error for invalid attribute value")
			}
		})
	}
}

func TestApplyTierSoftCapRejectsInvalidConfiguration(t *testing.T) {
	tests := []struct {
		name  string
		tiers []SoftCapTier
	}{
		{
			name: "empty tiers",
		},
		{
			name: "first tier does not start at zero",
			tiers: []SoftCapTier{
				{StartAt: 10, Efficiency: 1},
			},
		},
		{
			name: "duplicate boundaries",
			tiers: []SoftCapTier{
				{StartAt: 0, Efficiency: 1},
				{StartAt: 100, Efficiency: 0.75},
				{StartAt: 100, Efficiency: 0.5},
			},
		},
		{
			name: "invalid efficiency",
			tiers: []SoftCapTier{
				{StartAt: 0, Efficiency: 1.5},
			},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := ApplySoftCap(150, SoftCapConfig{
				Model: SoftCapModelTiers,
				Tiers: test.tiers,
			})

			if err == nil {
				t.Fatal("expected an error for invalid tier configuration")
			}
		})
	}
}

func TestApplySmoothSoftCapRejectsInvalidScale(t *testing.T) {
	scales := []float64{
		0,
		-1,
		math.NaN(),
		math.Inf(1),
	}

	for _, scale := range scales {
		_, err := ApplySoftCap(100, SoftCapConfig{
			Model: SoftCapModelSmooth,
			Smooth: &SmoothSoftCapConfig{
				Scale: scale,
			},
		})

		if err == nil {
			t.Fatalf("expected an error for invalid scale %v", scale)
		}
	}
}
