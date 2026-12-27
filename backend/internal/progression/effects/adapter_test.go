package effects

import (
	"testing"

	"broarena/internal/progression/attributes"
	"broarena/internal/progression/catalog"
)

func TestConvertNodeEffects(t *testing.T) {
	node := catalog.Node{
		ID: "combat_damage_01",
		Effects: []catalog.Effect{
			{
				ID:        "flat_damage",
				Stat:      "physical_damage",
				Operation: catalog.EffectOperationFlat,
				Value:     10,
			},
			{
				ID:        "increased_damage",
				Stat:      "physical_damage",
				Operation: catalog.EffectOperationIncreased,
				Value:     0.15,
			},
			{
				ID:        "more_damage",
				Stat:      "physical_damage",
				Operation: catalog.EffectOperationMore,
				Value:     0.25,
			},
		},
	}

	modifiers, err := ConvertNodeEffects(node)
	if err != nil {
		t.Fatal(err)
	}

	if len(modifiers) != 3 {
		t.Fatalf("expected 3 modifiers, got %d", len(modifiers))
	}

	tests := []struct {
		name      string
		id        string
		operation attributes.ModifierOperation
		value     float64
	}{
		{
			name:      "flat",
			id:        "combat_damage_01:flat_damage",
			operation: attributes.ModifierOperationFlat,
			value:     10,
		},
		{
			name:      "increased",
			id:        "combat_damage_01:increased_damage",
			operation: attributes.ModifierOperationIncreased,
			value:     0.15,
		},
		{
			name:      "more",
			id:        "combat_damage_01:more_damage",
			operation: attributes.ModifierOperationMore,
			value:     0.25,
		},
	}

	for i, test := range tests {
		if modifiers[i].ID != test.id {
			t.Errorf(
				"%s: expected ID %q, got %q",
				test.name,
				test.id,
				modifiers[i].ID,
			)
		}

		if modifiers[i].Operation != test.operation {
			t.Errorf(
				"%s: expected operation %q, got %q",
				test.name,
				test.operation,
				modifiers[i].Operation,
			)
		}

		if modifiers[i].Value != test.value {
			t.Errorf(
				"%s: expected value %v, got %v",
				test.name,
				test.value,
				modifiers[i].Value,
			)
		}

		if modifiers[i].SourceID != node.ID {
			t.Errorf(
				"%s: expected source ID %q, got %q",
				test.name,
				node.ID,
				modifiers[i].SourceID,
			)
		}
	}
}

func TestConvertNodeEffectsRejectsInvalidNode(t *testing.T) {
	_, err := ConvertNodeEffects(catalog.Node{
		Effects: []catalog.Effect{},
	})

	if err == nil {
		t.Fatal("expected an error for an empty node ID")
	}
}

func TestConvertNodeEffectsRejectsDuplicateIDs(t *testing.T) {
	node := catalog.Node{
		ID: "combat_01",
		Effects: []catalog.Effect{
			{
				ID:        "damage",
				Stat:      "physical_damage",
				Operation: catalog.EffectOperationFlat,
				Value:     10,
			},
			{
				ID:        "damage",
				Stat:      "physical_damage",
				Operation: catalog.EffectOperationFlat,
				Value:     20,
			},
		},
	}

	_, err := ConvertNodeEffects(node)

	if err == nil {
		t.Fatal("expected an error for duplicate effect IDs")
	}
}

func TestConvertNodeEffectsRejectsUnsupportedOperations(t *testing.T) {
	tests := []struct {
		name      string
		operation catalog.EffectOperation
	}{
		{
			name:      "conversion",
			operation: catalog.EffectOperationConversion,
		},
		{
			name:      "unlock",
			operation: catalog.EffectOperationUnlock,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			node := catalog.Node{
				ID: "test_node",
				Effects: []catalog.Effect{
					{
						ID:        "test_effect",
						Stat:      "physical_damage",
						Operation: test.operation,
					},
				},
			}

			_, err := ConvertNodeEffects(node)

			if err == nil {
				t.Fatal("expected an error for unsupported operation")
			}
		})
	}
}
