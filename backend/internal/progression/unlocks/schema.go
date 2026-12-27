package unlocks

// UnlockCategory identifies the gameplay system affected by an unlock.
type UnlockCategory string

const (
	UnlockCategoryWeapon         UnlockCategory = "weapon"
	UnlockCategoryCrafting       UnlockCategory = "crafting"
	UnlockCategoryProfession     UnlockCategory = "profession"
	UnlockCategoryBuilding       UnlockCategory = "building"
	UnlockCategoryGardening      UnlockCategory = "gardening"
	UnlockCategorySpecialization UnlockCategory = "specialization"
)

// UnlockDefinition describes a capability that can be unlocked
// through the progression system.
type UnlockDefinition struct {
	ID          string
	Category    UnlockCategory
	Name        string
	Description string
}

// UnlockGrant connects an unlock definition to a progression node.
type UnlockGrant struct {
	NodeID   string
	UnlockID string
}

// UnlockCatalog contains all available unlock definitions
// and their connections to progression nodes.
type UnlockCatalog struct {
	Definitions []UnlockDefinition
	Grants      []UnlockGrant
}

// CharacterUnlocks represents the currently available
// capabilities of a character.
//
// Unlocks are derived from the character's currently acquired
// progression nodes and are not permanent.
type CharacterUnlocks struct {
	UnlockIDs []string
}
