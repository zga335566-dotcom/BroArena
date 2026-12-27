package catalog

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const validCatalogJSON = `{
	"version": "test-v1",
	"start_node_id": "origin",
	"nodes": [
		{
			"id": "origin",
			"name": "Origin",
			"description": "Starting node",
			"type": "small",
			"domain": "combat",
			"position": {
				"x": 0,
				"y": 0
			},
			"connections": [],
			"cost": {
				"resource": "character",
				"amount": 0
			},
			"effects": []
		}
	]
}`

func TestLoad(t *testing.T) {
	graph, err := Load(strings.NewReader(validCatalogJSON))
	if err != nil {
		t.Fatalf("Load() returned unexpected error: %v", err)
	}

	if graph == nil {
		t.Fatal("Load() returned a nil graph")
	}

	if graph.StartNodeID() != "origin" {
		t.Errorf(
			"unexpected start node ID: got %q, want %q",
			graph.StartNodeID(),
			"origin",
		)
	}

	node, exists := graph.Node("origin")
	if !exists {
		t.Fatal("loaded graph does not contain the origin node")
	}

	if node.Name != "Origin" {
		t.Errorf(
			"unexpected node name: got %q, want %q",
			node.Name,
			"Origin",
		)
	}
}

func TestLoadRejectsInvalidJSON(t *testing.T) {
	input := `{"version": "test-v1", "nodes": [}`

	_, err := Load(strings.NewReader(input))
	if err == nil {
		t.Fatal("Load() expected an error for invalid JSON")
	}
}

func TestLoadRejectsUnknownFields(t *testing.T) {
	input := strings.Replace(
		validCatalogJSON,
		`"version":`,
		`"unknown_field": "unexpected", "version":`,
		1,
	)

	_, err := Load(strings.NewReader(input))
	if err == nil {
		t.Fatal("Load() expected an error for an unknown field")
	}
}

func TestLoadRejectsMultipleJSONValues(t *testing.T) {
	input := validCatalogJSON + ` {"version":"another-document"}`

	_, err := Load(strings.NewReader(input))
	if err == nil {
		t.Fatal("Load() expected an error for multiple JSON values")
	}
}

func TestLoadRejectsTrailingInvalidData(t *testing.T) {
	input := validCatalogJSON + ` unexpected-data`

	_, err := Load(strings.NewReader(input))
	if err == nil {
		t.Fatal("Load() expected an error for trailing invalid data")
	}
}

func TestLoadRejectsInvalidCatalog(t *testing.T) {
	input := strings.Replace(
		validCatalogJSON,
		`"version": "test-v1"`,
		`"version": ""`,
		1,
	)

	_, err := Load(strings.NewReader(input))
	if err == nil {
		t.Fatal("Load() expected an error for an invalid catalog")
	}
}

func TestLoadFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "catalog.json")

	if err := os.WriteFile(
		path,
		[]byte(validCatalogJSON),
		0600,
	); err != nil {
		t.Fatalf("failed to write test catalog: %v", err)
	}

	graph, err := LoadFile(path)
	if err != nil {
		t.Fatalf("LoadFile() returned unexpected error: %v", err)
	}

	if graph == nil {
		t.Fatal("LoadFile() returned a nil graph")
	}

	if graph.StartNodeID() != "origin" {
		t.Errorf(
			"unexpected start node ID: got %q, want %q",
			graph.StartNodeID(),
			"origin",
		)
	}
}

func TestLoadFileRejectsMissingFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "missing.json")

	_, err := LoadFile(path)
	if err == nil {
		t.Fatal("LoadFile() expected an error for a missing file")
	}
}
