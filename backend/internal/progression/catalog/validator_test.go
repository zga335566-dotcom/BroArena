package catalog

import (
	"math"
	"strings"
	"testing"
)

func validValidatorCatalog() Catalog {
	return Catalog{
		Version:     "test-v1",
		StartNodeID: "origin",
		Nodes: []Node{
			{
				ID:          "origin",
				Name:        "Origin",
				Type:        NodeTypeSmall,
				Domain:      DomainCombat,
				Connections: []string{},
				Cost: NodeCost{
					Resource: CostResourceCharacter,
					Amount:   0,
				},
				Effects: []Effect{},
			},
		},
	}
}

func TestValidateAcceptsFiniteEffectValues(t *testing.T) {
	tests := []struct {
		name  string
		value float64
	}{
		{name: "zero", value: 0},
		{name: "positive integer", value: 10},
		{name: "fraction", value: 0.15},
		{name: "negative value", value: -5},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			catalog := validValidatorCatalog()
			catalog.Nodes[0].Effects = []Effect{
				{
					ID:        "test-effect",
					Stat:      "damage",
					Operation: EffectOperationFlat,
					Value:     test.value,
				},
			}

			if err := Validate(catalog); err != nil {
				t.Fatalf("Validate() rejected finite value %v: %v", test.value, err)
			}
		})
	}
}

func TestValidateRejectsNonFiniteEffectValues(t *testing.T) {
	tests := []struct {
		name  string
		value float64
	}{
		{name: "NaN", value: math.NaN()},
		{name: "positive infinity", value: math.Inf(1)},
		{name: "negative infinity", value: math.Inf(-1)},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			catalog := validValidatorCatalog()
			catalog.Nodes[0].Effects = []Effect{
				{
					ID:        "test-effect",
					Stat:      "damage",
					Operation: EffectOperationFlat,
					Value:     test.value,
				},
			}

			err := Validate(catalog)
			if err == nil {
				t.Fatalf("Validate() accepted non-finite value %v", test.value)
			}

			if !strings.Contains(err.Error(), "non-finite value") {
				t.Errorf("unexpected validation error: %v", err)
			}
		})
	}
}

func TestValidateRejectsDuplicateExclusionGroups(t *testing.T) {
	catalog := validValidatorCatalog()
	catalog.Nodes[0].ExclusionGroups = []string{
		"combat-path",
		"combat-path",
	}

	err := Validate(catalog)
	if err == nil {
		t.Fatal("Validate() accepted duplicate exclusion groups")
	}

	if !strings.Contains(err.Error(), "duplicate exclusion group") {
		t.Errorf("unexpected validation error: %v", err)
	}
}

func TestValidateRejectsEmptyExclusionGroups(t *testing.T) {
	catalog := validValidatorCatalog()
	catalog.Nodes[0].ExclusionGroups = []string{
		"",
	}

	err := Validate(catalog)
	if err == nil {
		t.Fatal("Validate() accepted an empty exclusion group")
	}

	if !strings.Contains(err.Error(), "empty exclusion group") {
		t.Errorf("unexpected validation error: %v", err)
	}
}

func TestValidateAllowsDistinctExclusionGroups(t *testing.T) {
	catalog := validValidatorCatalog()
	catalog.Nodes[0].ExclusionGroups = []string{
		"combat-path",
		"profession-path",
	}

	if err := Validate(catalog); err != nil {
		t.Fatalf("Validate() rejected distinct exclusion groups: %v", err)
	}
}
