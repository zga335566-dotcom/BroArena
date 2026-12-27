package catalog

// Catalog describes one immutable version of the global progression tree.
type Catalog struct {
	Version     string `json:"version"`
	StartNodeID string `json:"start_node_id"`
	Nodes       []Node `json:"nodes"`
}

// NodeType identifies the gameplay role of a progression node.
type NodeType string

const (
	NodeTypeSmall    NodeType = "small"
	NodeTypeAdvanced NodeType = "advanced"
	NodeTypeNotable  NodeType = "notable"
	NodeTypeKeystone NodeType = "keystone"
	NodeTypeMastery  NodeType = "mastery"
	NodeTypeUnique   NodeType = "unique"
	NodeTypeUnlock   NodeType = "unlock"
)

// Domain identifies the gameplay system affected by a node.
type Domain string

const (
	DomainCombat     Domain = "combat"
	DomainDefense    Domain = "defense"
	DomainWeapon     Domain = "weapon"
	DomainProfession Domain = "profession"
	DomainUtility    Domain = "utility"
)

// Node describes one skill in the global progression graph.
type Node struct {
	ID              string       `json:"id"`
	Name            string       `json:"name"`
	Description     string       `json:"description"`
	Type            NodeType     `json:"type"`
	Domain          Domain       `json:"domain"`
	Subdomain       string       `json:"subdomain,omitempty"`
	Position        Position     `json:"position"`
	Connections     []string     `json:"connections"`
	Cost            NodeCost     `json:"cost"`
	Requirements    Requirements `json:"requirements,omitempty"`
	ExclusionGroups []string     `json:"exclusion_groups,omitempty"`
	Effects         []Effect     `json:"effects"`
}

// Position defines the node's coordinates on the skill tree map.
type Position struct {
	X int `json:"x"`
	Y int `json:"y"`
}

// CostResource identifies the progression currency used to purchase a node.
type CostResource string

const (
	CostResourceCharacter  CostResource = "character"
	CostResourceProfession CostResource = "profession"
)

// NodeCost defines the cost of acquiring a node.
type NodeCost struct {
	Resource CostResource `json:"resource"`
	Amount   int          `json:"amount"`
}

// Requirements defines the prerequisites for acquiring a node.
type Requirements struct {
	MinCharacterLevel    int      `json:"min_character_level,omitempty"`
	RequiredNodes        []string `json:"required_nodes,omitempty"`
	RequiredAchievements []string `json:"required_achievements,omitempty"`
}

// EffectOperation identifies how an effect modifies a game value.
type EffectOperation string

const (
	EffectOperationFlat       EffectOperation = "flat"
	EffectOperationIncreased  EffectOperation = "increased"
	EffectOperationMore       EffectOperation = "more"
	EffectOperationConversion EffectOperation = "conversion"
	EffectOperationUnlock     EffectOperation = "unlock"
)

// Effect describes a declarative gameplay modification.
// Actual execution is handled by the server-side effect engine.
type Effect struct {
	ID        string          `json:"id"`
	Stat      string          `json:"stat"`
	Operation EffectOperation `json:"operation"`
	Value     float64         `json:"value,omitempty"`
	Target    string          `json:"target,omitempty"`
}
