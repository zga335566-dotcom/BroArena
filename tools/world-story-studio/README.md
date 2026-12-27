# World & Story Studio — MVP foundation

The first implementation slice establishes a single authoring entry point alongside the existing map editor.

## Current scope
- A standalone browser-based studio page served by Vite.
- Story draft model and local browser persistence.
- Node list and inspector for dialogue, choices, conditions, and endings.
- Map catalog loaded from the existing `/maps/index.json` and `/maps/:id.json` assets when available.
- Explicit draft-only behavior. This MVP does not publish to a live server.

## Run
From the repository root:
```powershell
npm install
npm run dev
```
Open `http://127.0.0.1:43127/world-story-studio.html`.

## Important
This is an authoring prototype, not yet integrated with the Go runtime. It stores drafts in localStorage and exports JSON for inspection. It must not be treated as production content or connected to a production publish endpoint. Live publishing requires the separately specified authenticated Admin API, server-side validation, immutable content manifests, audit log, and rollback.

## Next implementation slices
1. Shared StoryDefinition and WorldDefinition contracts + strict Go validation.
2. Canvas placement and entity catalog integration with the existing map editor data.
3. Conditional placements with explicit character/party/global scope.
4. Graph canvas and branch simulation.
5. Go runtime and persistence.
6. Staging and authenticated production publishing.
