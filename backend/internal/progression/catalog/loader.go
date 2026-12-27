package catalog

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
)

// Load reads a progression catalog from a JSON reader
// and returns a validated runtime graph.
func Load(reader io.Reader) (*Graph, error) {
	decoder := json.NewDecoder(reader)
	decoder.DisallowUnknownFields()

	var definition Catalog

	if err := decoder.Decode(&definition); err != nil {
		return nil, fmt.Errorf("decode progression catalog: %w", err)
	}

	// Reject additional JSON values or trailing invalid data.
	var extra any

	if err := decoder.Decode(&extra); err != io.EOF {
		if err == nil {
			return nil, fmt.Errorf("progression catalog contains multiple JSON values")
		}

		return nil, fmt.Errorf("unexpected trailing data in progression catalog: %w", err)
	}

	graph, err := NewGraph(definition)
	if err != nil {
		return nil, fmt.Errorf("load progression catalog: %w", err)
	}

	return graph, nil
}

// LoadFile opens a JSON catalog file and builds its runtime graph.
func LoadFile(path string) (*Graph, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open progression catalog %q: %w", path, err)
	}
	defer file.Close()

	graph, err := Load(file)
	if err != nil {
		return nil, fmt.Errorf("load progression catalog file %q: %w", path, err)
	}

	return graph, nil
}
