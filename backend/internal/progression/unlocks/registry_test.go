package unlocks

import (
	"reflect"
	"testing"
)

func validUnlockCatalog() UnlockCatalog {
	return UnlockCatalog{
		Definitions: []UnlockDefinition{
			{
				ID:       "weapon.alabard",
				Category: UnlockCategoryWeapon,
				Name:     "Alabard Mastery",
			},
			{
				ID:       "crafting.advanced",
				Category: UnlockCategoryCrafting,
				Name:     "Advanced Crafting",
			},
			{
				ID:       "building.basic",
				Category: UnlockCategoryBuilding,
				Name:     "Basic Building",
			},
		},
		Grants: []UnlockGrant{
			{
				NodeID:   "weapon_mastery_01",
				UnlockID: "weapon.alabard",
			},
			{
				NodeID:   "crafting_01",
				UnlockID: "crafting.advanced",
			},
			{
				NodeID:   "building_01",
				UnlockID: "building.basic",
			},
		},
	}
}

func TestNewRegistry(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())

	if err != nil {
		t.Fatalf("NewRegistry() returned an error: %v", err)
	}

	if registry == nil {
		t.Fatal("NewRegistry() returned a nil registry")
	}

	if len(registry.Definitions()) != 3 {
		t.Fatalf(
			"expected 3 definitions, got %d",
			len(registry.Definitions()),
		)
	}
}

func TestNewRegistryRejectsDuplicateDefinitions(t *testing.T) {
	catalog := validUnlockCatalog()
	catalog.Definitions = append(
		catalog.Definitions,
		catalog.Definitions[0],
	)

	_, err := NewRegistry(catalog)

	if err == nil {
		t.Fatal("expected an error for duplicate definitions")
	}
}

func TestNewRegistryRejectsUnknownUnlockReference(t *testing.T) {
	catalog := validUnlockCatalog()
	catalog.Grants[0].UnlockID = "unknown.unlock"

	_, err := NewRegistry(catalog)

	if err == nil {
		t.Fatal("expected an error for unknown unlock reference")
	}
}

func TestNewRegistryRejectsInvalidCategory(t *testing.T) {
	catalog := validUnlockCatalog()
	catalog.Definitions[0].Category = "unknown"

	_, err := NewRegistry(catalog)

	if err == nil {
		t.Fatal("expected an error for invalid category")
	}
}

func TestNewRegistryRejectsDuplicateGrants(t *testing.T) {
	catalog := validUnlockCatalog()
	catalog.Grants = append(
		catalog.Grants,
		catalog.Grants[0],
	)

	_, err := NewRegistry(catalog)

	if err == nil {
		t.Fatal("expected an error for duplicate grants")
	}
}

func TestUnlocksForNodes(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	character := registry.UnlocksForNodes([]string{
		"weapon_mastery_01",
		"crafting_01",
	})

	expected := []string{
		"crafting.advanced",
		"weapon.alabard",
	}

	if !reflect.DeepEqual(character.UnlockIDs, expected) {
		t.Fatalf(
			"expected unlocks %v, got %v",
			expected,
			character.UnlockIDs,
		)
	}
}

func TestUnlocksForNodesSupportsPartialReset(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	acquiredNodes := []string{
		"weapon_mastery_01",
		"crafting_01",
		"building_01",
	}

	// Simulate resetting only the weapon node.
	acquiredNodes = []string{
		"crafting_01",
		"building_01",
	}

	character := registry.UnlocksForNodes(acquiredNodes)

	expected := []string{
		"building.basic",
		"crafting.advanced",
	}

	if !reflect.DeepEqual(character.UnlockIDs, expected) {
		t.Fatalf(
			"expected unlocks after partial reset %v, got %v",
			expected,
			character.UnlockIDs,
		)
	}
}

func TestUnlockCanBeRegained(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	withoutNode := registry.UnlocksForNodes(nil)

	if registry.HasUnlock(withoutNode, "weapon.alabard") {
		t.Fatal("weapon unlock should not be available")
	}

	withNode := registry.UnlocksForNodes([]string{
		"weapon_mastery_01",
	})

	if !registry.HasUnlock(withNode, "weapon.alabard") {
		t.Fatal("weapon unlock should be available again")
	}
}

func TestHasUnlock(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	character := registry.UnlocksForNodes([]string{
		"weapon_mastery_01",
	})

	if !registry.HasUnlock(character, "weapon.alabard") {
		t.Fatal("expected weapon unlock to exist")
	}

	if registry.HasUnlock(character, "crafting.advanced") {
		t.Fatal("unexpected crafting unlock")
	}
}

func TestDefinitionsAreDeterministic(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	first := registry.Definitions()
	second := registry.Definitions()

	if !reflect.DeepEqual(first, second) {
		t.Fatal("definitions are not deterministic")
	}

	for i := 1; i < len(first); i++ {
		if first[i-1].ID >= first[i].ID {
			t.Fatal("definitions are not sorted by ID")
		}
	}
}

func TestUnlocksForNodesAreDeterministic(t *testing.T) {
	registry, err := NewRegistry(validUnlockCatalog())
	if err != nil {
		t.Fatal(err)
	}

	first := registry.UnlocksForNodes([]string{
		"weapon_mastery_01",
		"crafting_01",
		"building_01",
	})

	second := registry.UnlocksForNodes([]string{
		"building_01",
		"weapon_mastery_01",
		"crafting_01",
	})

	if !reflect.DeepEqual(first, second) {
		t.Fatal("unlock results depend on node order")
	}
}

func TestRegistryHandlesNilReceiver(t *testing.T) {
	var registry *Registry

	if _, exists := registry.Definition("weapon.alabard"); exists {
		t.Fatal("nil registry should not return a definition")
	}

	if registry.UnlocksForNodes(nil).UnlockIDs != nil {
		t.Fatal("nil registry should return empty unlocks")
	}

	if registry.HasUnlock(CharacterUnlocks{}, "weapon.alabard") {
		t.Fatal("nil registry should not grant unlocks")
	}
}
