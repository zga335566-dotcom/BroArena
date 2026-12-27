package unlocks

import (
	"fmt"
	"sort"
	"strings"
)

// Registry provides read-only access to unlock definitions
// and their progression node associations.
type Registry struct {
	definitions  map[string]UnlockDefinition
	grantsByNode map[string][]string
}

// NewRegistry validates an unlock catalog and creates a registry.
func NewRegistry(catalog UnlockCatalog) (*Registry, error) {
	registry := &Registry{
		definitions: make(
			map[string]UnlockDefinition,
			len(catalog.Definitions),
		),
		grantsByNode: make(
			map[string][]string,
			len(catalog.Grants),
		),
	}

	for _, definition := range catalog.Definitions {
		if err := validateDefinition(definition); err != nil {
			return nil, err
		}

		if _, exists := registry.definitions[definition.ID]; exists {
			return nil, fmt.Errorf(
				"duplicate unlock definition ID %q",
				definition.ID,
			)
		}

		registry.definitions[definition.ID] = definition
	}

	seenGrants := make(map[string]struct{}, len(catalog.Grants))

	for _, grant := range catalog.Grants {
		if strings.TrimSpace(grant.NodeID) == "" {
			return nil, fmt.Errorf(
				"unlock grant has an empty node ID",
			)
		}

		if strings.TrimSpace(grant.UnlockID) == "" {
			return nil, fmt.Errorf(
				"unlock grant for node %q has an empty unlock ID",
				grant.NodeID,
			)
		}

		if _, exists := registry.definitions[grant.UnlockID]; !exists {
			return nil, fmt.Errorf(
				"unlock grant references unknown definition %q",
				grant.UnlockID,
			)
		}

		grantKey := grant.NodeID + "\x00" + grant.UnlockID

		if _, exists := seenGrants[grantKey]; exists {
			return nil, fmt.Errorf(
				"duplicate unlock grant for node %q and unlock %q",
				grant.NodeID,
				grant.UnlockID,
			)
		}

		seenGrants[grantKey] = struct{}{}

		registry.grantsByNode[grant.NodeID] = append(
			registry.grantsByNode[grant.NodeID],
			grant.UnlockID,
		)
	}

	for nodeID := range registry.grantsByNode {
		sort.Strings(registry.grantsByNode[nodeID])
	}

	return registry, nil
}

// Definition returns an unlock definition by ID.
func (r *Registry) Definition(
	id string,
) (UnlockDefinition, bool) {
	if r == nil {
		return UnlockDefinition{}, false
	}

	definition, exists := r.definitions[id]

	return definition, exists
}

// Definitions returns all definitions in deterministic ID order.
func (r *Registry) Definitions() []UnlockDefinition {
	if r == nil {
		return nil
	}

	result := make(
		[]UnlockDefinition,
		0,
		len(r.definitions),
	)

	for _, definition := range r.definitions {
		result = append(result, definition)
	}

	sort.Slice(result, func(i, j int) bool {
		return result[i].ID < result[j].ID
	})

	return result
}

// UnlocksForNodes calculates currently available unlocks
// from the character's acquired progression nodes.
func (r *Registry) UnlocksForNodes(
	acquiredNodeIDs []string,
) CharacterUnlocks {
	if r == nil {
		return CharacterUnlocks{}
	}

	unlocked := make(map[string]struct{})

	for _, nodeID := range acquiredNodeIDs {
		for _, unlockID := range r.grantsByNode[nodeID] {
			unlocked[unlockID] = struct{}{}
		}
	}

	result := CharacterUnlocks{
		UnlockIDs: make([]string, 0, len(unlocked)),
	}

	for unlockID := range unlocked {
		result.UnlockIDs = append(
			result.UnlockIDs,
			unlockID,
		)
	}

	sort.Strings(result.UnlockIDs)

	return result
}

// HasUnlock checks whether a character currently has an unlock.
func (r *Registry) HasUnlock(
	character CharacterUnlocks,
	unlockID string,
) bool {
	if r == nil || unlockID == "" {
		return false
	}

	index := sort.SearchStrings(
		character.UnlockIDs,
		unlockID,
	)

	return index < len(character.UnlockIDs) &&
		character.UnlockIDs[index] == unlockID
}

func validateDefinition(definition UnlockDefinition) error {
	if strings.TrimSpace(definition.ID) == "" {
		return fmt.Errorf(
			"unlock definition ID must not be empty",
		)
	}

	if !isValidUnlockCategory(definition.Category) {
		return fmt.Errorf(
			"unlock %q has invalid category %q",
			definition.ID,
			definition.Category,
		)
	}

	if strings.TrimSpace(definition.Name) == "" {
		return fmt.Errorf(
			"unlock %q has an empty name",
			definition.ID,
		)
	}

	return nil
}

func isValidUnlockCategory(category UnlockCategory) bool {
	switch category {
	case UnlockCategoryWeapon,
		UnlockCategoryCrafting,
		UnlockCategoryProfession,
		UnlockCategoryBuilding,
		UnlockCategoryGardening,
		UnlockCategorySpecialization:
		return true
	default:
		return false
	}
}
