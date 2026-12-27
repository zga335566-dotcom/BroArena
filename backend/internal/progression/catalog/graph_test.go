package catalog

import (
	"reflect"
	"testing"
)

// newTestCatalog creates a valid graph used by graph tests.
//
// Graph layout:
//
//        B
//       / \
//      A   D
//       \ /
//        C
//
func newTestCatalog() Catalog {
	return Catalog{
		Version:     "test-v1",
		StartNodeID: "A",
		Nodes: []Node{
			{
				ID:          "A",
				Name:        "Start",
				Type:        NodeTypeSmall,
				Domain:      DomainCombat,
				Connections: []string{"C", "B"},
				Cost: NodeCost{
					Resource: CostResourceCharacter,
					Amount:   0,
				},
			},
			{
				ID:          "B",
				Name:        "Path B",
				Type:        NodeTypeSmall,
				Domain:      DomainCombat,
				Connections: []string{"D", "A"},
				Cost: NodeCost{
					Resource: CostResourceCharacter,
					Amount:   1,
				},
			},
			{
				ID:          "C",
				Name:        "Path C",
				Type:        NodeTypeSmall,
				Domain:      DomainDefense,
				Connections: []string{"D", "A"},
				Cost: NodeCost{
					Resource: CostResourceCharacter,
					Amount:   1,
				},
			},
			{
				ID:          "D",
				Name:        "Destination",
				Type:        NodeTypeNotable,
				Domain:      DomainCombat,
				Connections: []string{"B", "C"},
				Cost: NodeCost{
					Resource: CostResourceCharacter,
					Amount:   3,
				},
			},
		},
	}
}

func TestNewGraph(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatalf("NewGraph() returned unexpected error: %v", err)
	}

	if graph.StartNodeID() != "A" {
		t.Errorf(
			"StartNodeID() = %q, want %q",
			graph.StartNodeID(),
			"A",
		)
	}
}

func TestNewGraphRejectsInvalidCatalog(t *testing.T) {
	catalog := newTestCatalog()
	catalog.Nodes[1].Connections = []string{"missing-node"}

	_, err := NewGraph(catalog)
	if err == nil {
		t.Fatal("NewGraph() expected an error for invalid catalog")
	}
}

func TestNode(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	node, exists := graph.Node("D")
	if !exists {
		t.Fatal("Node(D) was not found")
	}

	if node.Name != "Destination" {
		t.Errorf(
			"Node(D).Name = %q, want %q",
			node.Name,
			"Destination",
		)
	}

	if _, exists := graph.Node("missing"); exists {
		t.Error("Node(missing) unexpectedly exists")
	}
}

func TestNodeReturnsDefensiveCopy(t *testing.T) {
	catalog := newTestCatalog()

	catalog.Nodes[0].Requirements.RequiredNodes = []string{"B"}
	catalog.Nodes[0].Requirements.RequiredAchievements = []string{"achievement-1"}
	catalog.Nodes[0].ExclusionGroups = []string{"combat-path"}
	catalog.Nodes[0].Effects = []Effect{
		{
			ID:        "effect-1",
			Stat:      "damage",
			Operation: EffectOperationFlat,
			Value:     10,
		},
	}

	graph, err := NewGraph(catalog)
	if err != nil {
		t.Fatal(err)
	}

	node, exists := graph.Node("A")
	if !exists {
		t.Fatal("Node(A) was not found")
	}

	node.Connections[0] = "corrupted"
	node.Requirements.RequiredNodes[0] = "corrupted"
	node.Requirements.RequiredAchievements[0] = "corrupted"
	node.ExclusionGroups[0] = "corrupted"
	node.Effects[0].Value = 999

	original, exists := graph.Node("A")
	if !exists {
		t.Fatal("Node(A) disappeared after mutation")
	}

	if original.Connections[0] != "C" {
		t.Error("Node connections were modified externally")
	}

	if original.Requirements.RequiredNodes[0] != "B" {
		t.Error("Node requirements were modified externally")
	}

	if original.Requirements.RequiredAchievements[0] != "achievement-1" {
		t.Error("Node achievement requirements were modified externally")
	}

	if original.ExclusionGroups[0] != "combat-path" {
		t.Error("Node exclusion groups were modified externally")
	}

	if original.Effects[0].Value != 10 {
		t.Error("Node effects were modified externally")
	}
}

func TestNeighbors(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	neighbors := graph.Neighbors("A")
	expected := []string{"B", "C"}

	if !reflect.DeepEqual(neighbors, expected) {
		t.Errorf("Neighbors(A) = %v, want %v", neighbors, expected)
	}

	if graph.Neighbors("missing") != nil {
		t.Error("Neighbors(missing) should return nil")
	}
}

func TestNeighborsReturnsDefensiveCopy(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	neighbors := graph.Neighbors("A")
	neighbors[0] = "corrupted"

	expected := []string{"B", "C"}
	actual := graph.Neighbors("A")

	if !reflect.DeepEqual(actual, expected) {
		t.Errorf(
			"Neighbors(A) was modified externally: got %v, want %v",
			actual,
			expected,
		)
	}
}

func TestShortestPath(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name string
		from string
		to   string
		want []string
	}{
		{
			name: "shortest path",
			from: "A",
			to:   "D",
			want: []string{"A", "B", "D"},
		},
		{
			name: "reverse path",
			from: "D",
			to:   "A",
			want: []string{"D", "B", "A"},
		},
		{
			name: "same node",
			from: "A",
			to:   "A",
			want: []string{"A"},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, exists := graph.ShortestPath(test.from, test.to)

			if !exists {
				t.Fatal("ShortestPath() did not find an expected path")
			}

			if !reflect.DeepEqual(got, test.want) {
				t.Errorf(
					"ShortestPath(%q, %q) = %v, want %v",
					test.from,
					test.to,
					got,
					test.want,
				)
			}
		})
	}
}

func TestShortestPathRejectsUnknownNodes(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name string
		from string
		to   string
	}{
		{
			name: "unknown source",
			from: "missing",
			to:   "A",
		},
		{
			name: "unknown destination",
			from: "A",
			to:   "missing",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			path, exists := graph.ShortestPath(test.from, test.to)

			if exists {
				t.Errorf("expected no path, got %v", path)
			}
		})
	}
}

func TestReachableFrom(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	got := graph.ReachableFrom("A")
	want := []string{"A", "B", "C", "D"}

	if !reflect.DeepEqual(got, want) {
		t.Errorf("ReachableFrom(A) = %v, want %v", got, want)
	}
}

func TestReachableFromUnknownNode(t *testing.T) {
	graph, err := NewGraph(newTestCatalog())
	if err != nil {
		t.Fatal(err)
	}

	if graph.ReachableFrom("missing") != nil {
		t.Error("ReachableFrom(missing) should return nil")
	}
}

func TestGraphDoesNotDependOnOriginalCatalog(t *testing.T) {
	catalog := newTestCatalog()

	graph, err := NewGraph(catalog)
	if err != nil {
		t.Fatal(err)
	}

	catalog.Nodes[0].Name = "Modified"
	catalog.Nodes[0].Connections[0] = "corrupted"

	node, exists := graph.Node("A")
	if !exists {
		t.Fatal("Node(A) was not found")
	}

	if node.Name != "Start" {
		t.Error("Graph was modified through the original catalog")
	}

	if !reflect.DeepEqual(graph.Neighbors("A"), []string{"B", "C"}) {
		t.Error("Graph connections were modified through the original catalog")
	}
}