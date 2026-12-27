// Add the test to the compiler's virtual view only. No backend files are written.
import { resolve } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const cwd = resolve("../../backend");
const overlay = resolve("test-results/overlay.json");
mkdirSync("test-results", { recursive: true });
writeFileSync(
  overlay,
  JSON.stringify({
    Replace: {
      [resolve(cwd, "internal/progression/studio_compat_test.go")]: resolve(
        "tests/compat.go.txt",
      ),
    },
  }),
);
const file = resolve(process.argv[2] ?? "src/example.json");
execFileSync(
  "go",
  [
    "test",
    "-overlay",
    overlay,
    "-count=1",
    "-run",
    "^TestStudioCompatibility$",
    "-v",
    "./internal/progression",
  ],
  { cwd, env: { ...process.env, STUDIO_CATALOG: file }, stdio: "inherit" },
);
