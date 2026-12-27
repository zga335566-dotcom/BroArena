
package attributes

// AttributeID uniquely identifies a primary character attribute.
type AttributeID string

const (
	AttributeStrength     AttributeID = "strength"
	AttributeDexterity    AttributeID = "dexterity"
	AttributeIntelligence AttributeID = "intelligence"
)

// AttributeSet contains the primary attributes of a character.
//
// Values are represented as float64 to support future modifiers
// from equipment, progression nodes, buffs, and other game systems.
type AttributeSet struct {
	Strength     float64 `json:"strength"`
	Dexterity    float64 `json:"dexterity"`
	Intelligence float64 `json:"intelligence"`
}

// Get returns the value of the requested primary attribute.
func (a AttributeSet) Get(id AttributeID) (float64, bool) {
	switch id {
	case AttributeStrength:
		return a.Strength, true
	case AttributeDexterity:
		return a.Dexterity, true
	case AttributeIntelligence:
		return a.Intelligence, true
	default:
		return 0, false
	}
}

// SoftCapModel identifies the mathematical model used
// to calculate diminishing returns for an attribute.
type SoftCapModel string

const (
	// SoftCapModelNone applies no diminishing returns.
	SoftCapModelNone SoftCapModel = "none"

	// SoftCapModelTiers applies configurable efficiency tiers.
	SoftCapModelTiers SoftCapModel = "tiers"

	// SoftCapModelSmooth applies a continuous diminishing-return curve.
	SoftCapModelSmooth SoftCapModel = "smooth"
)

// SoftCapTier defines the efficiency applied from a given value onward.
//
// StartAt defines the lower boundary of the tier.
// Efficiency is a multiplier: 1.0 means 100%, 0.75 means 75%.
type SoftCapTier struct {
	StartAt    float64 `json:"start_at"`
	Efficiency float64 `json:"efficiency"`
}

// SmoothSoftCapConfig defines a continuous diminishing-return curve.
//
// Scale controls how quickly the effective value approaches
// its asymptotic limit.
type SmoothSoftCapConfig struct {
	Scale float64 `json:"scale"`
}

// SoftCapConfig describes the diminishing-return rules
// for one primary attribute.
type SoftCapConfig struct {
	Model  SoftCapModel         `json:"model"`
	Tiers  []SoftCapTier        `json:"tiers,omitempty"`
	Smooth *SmoothSoftCapConfig `json:"smooth,omitempty"`
}

// AttributeRules contains the progression rules for primary attributes.
//
// Different attributes may use different soft-cap models.
type AttributeRules struct {
	SoftCaps map[AttributeID]SoftCapConfig `json:"soft_caps"`
}
