# World & Story Studio — integrated authoring model

## Implemented prototype slice

The studio now has a combined workspace with two modes:
- World: loads the repository's map index and map JSON using the same map and prop contracts as the existing game; renders tiles and placed props with the existing pixel-art assets; supports selecting, placing, and erasing objects; supports pan and zoom.
- Story: edits a story draft, node types, dialogue/journal text, and graph transitions.
- Object inspector: attaches declarative condition fields to a map object: visibility, spawn, interaction, and visual variant.
- Project export: downloads one JSON bundle containing the selected map, story definition, and placement rules.
- Draft persistence: stores the project and map draft locally in the browser.

## Important semantics

Placement rules are authoring metadata only in this prototype. The Go runtime does not yet evaluate them. Condition strings are not executable scripts and must later be parsed into a strict typed expression AST with an allowlist of operators, fields, and event names. Never evaluate these strings as JavaScript, Go, Lua, SQL, or shell commands.

Map object placement is currently stored in the map's existing `objects` collection. Existing map object schema remains unchanged; story conditions are stored in a separate project bundle keyed by stable object ID.

The project export is not a deployable server content package yet. Do not copy it directly into production maps or enable live publish until a matching Go schema validator/runtime, migration strategy, authenticated Admin API, audit log, immutable version storage, and rollback flow are implemented.

## Current limitations

- This is a functional UI prototype, not a finished professional editor.
- Map tile painting, collision editing, undo/redo, entity definition editing, asset browser, and multi-selection are not part of this slice.
- The graph is presented as selectable node cards; drag-and-connect graph canvas is still pending.
- Conditional object rules are editable but not simulated in a character-specific preview yet.
- Map draft persistence follows the existing browser-local draft approach; project bundle export is the portable backup.
- No live server publish action is present.

## Next work

1. Introduce versioned shared WorldDefinition / StoryDefinition schemas and typed condition AST.
2. Build a true graph canvas and branch-path simulator.
3. Add tile editing, collision overlays, undo/redo, object duplication and snapping.
4. Add entity catalog metadata (NPC archetypes, monsters, interactables, loot).
5. Add character-specific conditional placement preview and validate object/branch references.
6. Implement Go runtime support and persistence before any production publication.

## Latest graph-authoring slice

- Story nodes now have persisted canvas positions.
- The story workspace renders a node canvas with directional transition connectors and labels.
- Nodes can be repositioned by dragging; positions are stored with the story draft.
- A lightweight playtest preview can start at the story start node and follow outgoing transitions to inspect dialogue and branch flow.

The preview is an authoring aid only: it does not mutate character quest state, enforce permanent choice persistence, model party instances, or run server-side conditions. It should not be used to certify quest behavior.

## Typed story variables and condition preview

The authoring prototype now supports declared story variables:
- stable identifier, display label, value type (boolean / number / string), scope (character / party instance / world), and default value;
- transition conditions using a deliberately small comparison grammar, for example `shepherd_helped == true`, `reputation >= 10`, or `route == "helped"`;
- parser validation checks that referenced variables exist, literal types match, and ordered comparisons are numeric;
- preview mode lets the author override variable values and only offers transitions whose conditions evaluate to true;
- map preview can hide conditional placements when their `visibleWhen` or `spawnWhen` condition is false for the selected preview state;
- export is blocked if the story graph, map-object references, or condition expressions are invalid.

Conditions are parsed into typed comparisons and evaluated by a small allowlisted evaluator. No dynamic code evaluation is used. This is editor-side simulation only; the Go server still needs an independently implemented parser, validator, persistence model, and runtime before these conditions have any effect in the live game.

Variable scope is authoring metadata at this stage. Character, party-instance, and world persistence semantics are not implemented by the game runtime yet.

## Build automation

A GitHub Actions workflow now runs `npm ci` and `npm run build` for pushes to `feature/story-editor-live` and pull requests targeting `main`. The workflow has been added, but no run result has been observed yet; a green build must not be assumed until GitHub Actions reports it.

## Reusable Entity Catalog (authoring prototype)

The World workspace now includes a reusable entity catalog. An entity definition has:
- a stable authoring ID and display name;
- a category: NPC, monster, interactable, container, or decoration;
- a visual archetype selected from the existing game prop catalog;
- an authoring behavior profile: idle, patrol, guard, hostile, vendor, questgiver, or passive;
- a description and tags for content organization.

A map object's inspector can link that placement to an entity definition with the same visual archetype. Renaming an entity updates its placement references. Deleting a referenced entity requires confirmation and clears those references. Project validation checks duplicate/invalid IDs, missing entity references, and visual-archetype mismatches. Entity definitions and links are included in the exported studio bundle and local project draft.

Compatibility: older local drafts without an entity catalog are loaded with an empty catalog. Existing `LocationMap` and `MapObject` runtime schemas remain unchanged.

Important boundary: this is an authoring/catalog contract only. Behavior profiles are metadata, not live AI implementation. Entity definitions are not yet consumed by the Go server or Phaser runtime. The next integration stage must add a versioned content schema, independent Go-side validation, runtime spawn/behavior resolution, and migration strategy before any live-game effect.

## Direct entity placement

Entity catalog cards now have a **Place on map** action. Choosing it switches the editor to the world workspace, selects the entity's visual archetype and placement tool, and arms a one-shot entity binding. The next map click creates a normal map object plus a placement rule linked to the entity's stable ID. The binding is cleared after placement or when the author switches away from the placement tool, preventing accidental reuse on later objects.

The object inspector also allows choosing an existing entity definition with a matching visual archetype. Condition edits now persist immediately to the project draft.

The placement remains an editor-side authoring association. It does not yet cause the live Phaser client or Go server to spawn an entity from the catalog. The map object format is intentionally unchanged for compatibility.

## Entity placement details

The placement inspector now includes authoring metadata for facing direction and an optional patrol route. Patrol routes are entered as tile coordinates separated by semicolons, for example `4,5; 8,5; 8,9`. The map canvas draws the route and waypoint markers for review. Validation rejects malformed coordinate input in the editor and reports waypoints outside the current map bounds. Clearing the route removes its preview.

These fields are stored in the studio placement rule, not in the legacy `MapObject` type. They describe intended runtime behavior only; the Phaser client and Go server do not yet execute patrol movement or orientation from this bundle. Runtime behavior will require a versioned content contract and server-side validation before it is enabled in game.

## NPC Inspector and story binding

NPC/questgiver entity definitions now support an optional authoring profile:
- dialogue lines (one line per entry);
- a link to a node in the current story graph;
- interaction radius in map tiles;
- active-from and active-until hours.

The story graph displays the number of linked NPC definitions on each node. Selecting a node shows its linked NPCs and, when a linked NPC has a placement on the currently open map, offers a shortcut to select and highlight that placement in the map editor. The project validator checks the linked story-node ID and NPC profile ranges.

Compatibility: entity profiles are optional and older drafts are upgraded in memory with defaults when the NPC inspector is opened. Profiles are exported as part of the studio bundle.

Runtime boundary: dialogue lines, schedule, interaction radius, and story-node binding are authoring data only. They do not yet drive NPC dialogue, daily schedules, interaction range, or quest progression in Phaser/Go. A future shared versioned schema and server-authoritative runtime must define these semantics before production use.

## Daily NPC Schedule authoring

NPC profiles now include an optional daily schedule. Each schedule entry has a stable ID, label, activity (idle / work / sleep / patrol), start and end game-hour, and destination tile coordinates on the currently edited map. The inspector supports adding and removing entries and editing these values. Project validation checks IDs, labels, hour ranges, overlapping intervals, integer non-negative coordinates, and destination bounds against the active map.

Legacy NPC profiles are upgraded in memory with an empty schedule when opened. Schedule data is preserved in the studio project and exported bundle.

Runtime boundary: this schedule is authoring data only. It does not currently move NPCs, change AI state, or run a world clock in Phaser/Go. Before live use, the shared content schema must define map identity, time-zone/world-clock semantics, offline simulation behavior, schedule transitions, pathfinding, and server-authoritative execution. No live server content was changed by this editor work.

## Dialogue speaker binding

Dialogue story nodes now support an optional `speakerEntityId` reference to an NPC/questgiver entity definition. The node inspector provides a speaker selector, and the story preview displays the selected NPC's current name. Project validation reports missing references and references to non-NPC entity kinds. This keeps character identity separate from dialogue text and allows one NPC definition to speak in multiple story nodes.

This is still authoring/preview functionality. The exported story contains the speaker ID, but Phaser/Go runtime dialogue rendering and live content deployment are not implemented yet.

## Dialogue scenes and choice effects

Dialogue nodes can reference multiple NPC/questgiver entity definitions as scene participants. The previous single `speakerEntityId` field remains supported for older drafts; when no participant list exists, the preview falls back to that legacy speaker. Selecting participants writes stable entity IDs to `participantEntityIds`.

Each outgoing transition can also set story variables when selected. Effects are typed against the variable definition (boolean, number, or string), are applied in the local story preview before navigation, and are validated for missing variables and incompatible value types. Renaming a story variable updates both transition conditions and effect references.

These capabilities are authoring and local-preview behavior only. They do not execute on the Go server or Phaser runtime, and they are not a live publishing mechanism. Runtime execution must later be implemented server-authoritatively against a versioned content schema.

## Authored dialogue scenes

Dialogue nodes support ordered dialogue lines. Each line has a stable ID, optional NPC/questgiver speaker reference, text, and an authoring emotion tag (neutral, happy, sad, angry, worried). The inspector allows adding/removing lines and editing speaker, emotion, and text. The local story preview renders the lines as separate conversation bubbles and falls back to the legacy node text when no lines are configured. Validation checks that every line speaker references an existing NPC/questgiver.

Emotion tags currently affect editor preview styling only. They are metadata for future runtime portrait/expression/animation mapping; no character animation or in-game dialogue execution is implied.

## Map character import and dialogue actors

The Studio imports placed map character props into the Entity Catalog so they can be referenced by dialogue scenes. Import runs when a map opens and can also be triggered manually with **Import characters from map**. The current character props map to reusable templates: the player marker becomes a `player` actor and goblins become `monster` actors. Placement rules are linked to the matching entity template; multiple placements of the same prop type reuse one template. The spawn marker is intentionally excluded.

Dialogue participants and line speakers may reference NPC, monster, or player actor definitions (and questgiver behavior). Entity ID renames update placement links, scene participant references, legacy speaker references, and individual dialogue-line speakers.

Import creates authoring definitions and links only. It does not change runtime entity behavior or publish anything to the live game.

## Built-in story NPCs

The Entity Catalog is seeded with the four existing quest characters from the game, even when their runtime placement is currently created by `HallScene` rather than stored in a map JSON file:

- **Племянница** — gives the first quest in the shared hall.
- **Тётя** — receives the slime quest in the forest village.
- **Затупкович** — the aunt's husband; quest and alchemy progression.
- **Виссёр** — the blacksmith; crafting-material quest.

Their sprite props are also available in the map palette and as visual choices for entity definitions. The Studio seed only creates authoring templates; it does not move or duplicate the existing runtime NPC spawns, and it does not replace their current quest logic.
