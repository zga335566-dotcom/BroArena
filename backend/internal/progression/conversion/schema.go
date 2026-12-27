package conversion

// DamageType identifies a damage category.
type DamageType string

const (
	DamageTypePhysical  DamageType = "physical"
	DamageTypeFire      DamageType = "fire"
	DamageTypeCold      DamageType = "cold"
	DamageTypeLightning DamageType = "lightning"
	DamageTypePoison    DamageType = "poison"
	DamageTypeArcane    DamageType = "arcane"
)

// DamageConversion describes a conversion from one damage type
// into another.
type DamageConversion struct {
	ID       string
	SourceID string

	From DamageType
	To   DamageType

	// Fraction represents the percentage as a decimal.
	// Example: 0.25 means 25%.
	Fraction float64

	// Priority determines the order in which conversions are processed.
	// Lower values are processed first.
	Priority int
}

// DamageComponent represents a portion of damage.
//
// OriginalType identifies the original damage category.
// CurrentType identifies the category after conversions.
//
// This distinction allows future mechanics to distinguish
// original damage from converted damage.
type DamageComponent struct {
	OriginalType DamageType
	CurrentType  DamageType
	Amount       float64
}

// ConversionInput contains the initial damage and conversion rules.
type ConversionInput struct {
	Damage      []DamageComponent
	Conversions []DamageConversion
}

// ConversionResult contains the resulting damage components.
type ConversionResult struct {
	Components []DamageComponent
}
