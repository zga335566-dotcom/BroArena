package catalog

import (
	"fmt"
	"sort"
)

// Graph provides efficient read-only access to a progression graph.
type Graph struct {
	startNodeID string
	nodes       map[string]Node
	adjacency   map[string][]string
}

// NewGraph validates a catalog and builds its runtime graph representation.
func NewGraph(c Catalog) (*Graph, error) {
	if err := Validate(c); err != nil {
		return nil, fmt.Errorf("cannot build progression graph: %w", err)
	}

	graph := &Graph{
		startNodeID: c.StartNodeID,
		nodes:       make(map[string]Node, len(c.Nodes)),
		adjacency:   make(map[string][]string, len(c.Nodes)),
	}

	for _, node := range c.Nodes {
		graph.nodes[node.ID] = cloneNode(node)

		neighbors := append([]string(nil), node.Connections...)
		sort.Strings(neighbors)

		graph.adjacency[node.ID] = neighbors
	}

	return graph, nil
}

// StartNodeID returns the ID of the graph's starting node.
func (g *Graph) StartNodeID() string {
	return g.startNodeID
}

// Node returns a copy of a node by its ID.
func (g *Graph) Node(id string) (Node, bool) {
	node, exists := g.nodes[id]
	if !exists {
		return Node{}, false
	}

	return cloneNode(node), true
}

// Neighbors returns the IDs of nodes directly connected to the given node.
func (g *Graph) Neighbors(id string) []string {
	neighbors, exists := g.adjacency[id]
	if !exists {
		return nil
	}

	return append([]string(nil), neighbors...)
}

// ShortestPath finds the shortest path between two nodes using BFS.
//
// The returned path includes both the starting and destination nodes.
// The second return value is false when no path exists.
func (g *Graph) ShortestPath(from, to string) ([]string, bool) {
	if _, exists := g.nodes[from]; !exists {
		return nil, false
	}

	if _, exists := g.nodes[to]; !exists {
		return nil, false
	}

	if from == to {
		return []string{from}, true
	}

	visited := map[string]bool{
		from: true,
	}

	parent := make(map[string]string, len(g.nodes))
	queue := []string{from}

	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]

		for _, neighbor := range g.adjacency[current] {
			if visited[neighbor] {
				continue
			}

			visited[neighbor] = true
			parent[neighbor] = current

			if neighbor == to {
				return reconstructPath(parent, from, to), true
			}

			queue = append(queue, neighbor)
		}
	}

	return nil, false
}

// ReachableFrom returns all nodes reachable from the given node.
//
// The starting node is included in the result.
// The returned IDs are sorted for deterministic output.
func (g *Graph) ReachableFrom(start string) []string {
	if _, exists := g.nodes[start]; !exists {
		return nil
	}

	visited := map[string]bool{
		start: true,
	}

	queue := []string{start}
	result := make([]string, 0, len(g.nodes))

	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]

		result = append(result, current)

		for _, neighbor := range g.adjacency[current] {
			if visited[neighbor] {
				continue
			}

			visited[neighbor] = true
			queue = append(queue, neighbor)
		}
	}

	sort.Strings(result)

	return result
}

// reconstructPath reconstructs a path using the BFS parent map.
func reconstructPath(parent map[string]string, from, to string) []string {
	path := []string{to}

	for current := to; current != from; {
		current = parent[current]
		path = append(path, current)
	}

	for left, right := 0, len(path)-1; left < right; left, right = left+1, right-1 {
		path[left], path[right] = path[right], path[left]
	}

	return path
}

// cloneNode creates a defensive copy of a node and its nested slices.
func cloneNode(node Node) Node {
	node.Connections = append([]string(nil), node.Connections...)
	node.ExclusionGroups = append([]string(nil), node.ExclusionGroups...)
	node.Requirements.RequiredNodes = append(
		[]string(nil),
		node.Requirements.RequiredNodes...,
	)
	node.Requirements.RequiredAchievements = append(
		[]string(nil),
		node.Requirements.RequiredAchievements...,
	)
	node.Effects = append([]Effect(nil), node.Effects...)

	return node
}
