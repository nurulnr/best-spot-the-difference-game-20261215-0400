// Twin Lanterns entrypoint.
//
// The grader runs this file with Node. Its whole job is to hand over the
// entry exactly as it sits in the repository: the playable static game,
// the screenshots that show it off, and a dossier.json describing both.
// Nothing is built or transformed here; the game ships as plain files.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

// Resolve paths from this file, not from wherever Node was launched.
const rootDir = dirname(fileURLToPath(import.meta.url));

// In the grading container the destination is /output. Locally a developer
// can point MAKEFUN_OUTPUT_DIR somewhere writable to inspect the result.
const destination = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Size budget for this bounty: a modest dossier text, at most four
// screenshots of a quarter megabyte each, and a generous game tree.
const budget: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(rootDir, name);
  if (!existsSync(from)) return;
  cpSync(from, join(destination, name), { recursive: true });
}

mkdirSync(destination, { recursive: true });
copyTree("game");
mkdirSync(join(destination, "screenshots"), { recursive: true });
copyTree("screenshots");

try {
  const dossier = buildDossier(destination, budget);
  writeFileSync(join(destination, "dossier.json"), dossier);
  console.log("dossier.json written (" + dossier.length + " bytes)");
} catch (problem) {
  if (problem instanceof DossierError) {
    console.error("entry refused: " + problem.message);
    process.exitCode = 1;
  } else {
    throw problem;
  }
}
