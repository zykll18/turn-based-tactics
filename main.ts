// Thornbanner Tactics — entry hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus ES modules,
// no build step, no network). This program copies game/ and screenshots/ from
// beside this file into the output directory (/output in the grader, or
// $MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there with the vendored
// make.fun library, which is what the judge reads.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   (cd game && python3 -m http.server 8080)   # then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Empty a directory without removing the directory itself (it may be a mount). */
function clearContents(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(dir)) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

/** Copy one payload folder (game/ or screenshots/) into the output tree. */
function copyPayload(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ beside main.ts`);
  cpSync(from, join(out, name), { recursive: true });
}

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse anyway (screenshot count/size,
// game/ file count, total bytes and path length).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

clearContents(out);
copyPayload('game');
copyPayload('screenshots');

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Thornbanner Tactics handed in: dossier.json (${dossier.length} bytes) in ${out}`);
  console.log(describePayload(out));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(describePayload(out));
  process.exitCode = 1;
}

/** A short inventory of what was copied, to make a refusal easy to diagnose. */
function describePayload(dir: string): string {
  const lines: string[] = [];
  for (const name of ['game', 'screenshots']) {
    const root = join(dir, name);
    if (!existsSync(root)) {
      lines.push(`  ${name}/: missing`);
      continue;
    }
    let files = 0;
    let bytes = 0;
    const stack = [root];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const path = join(current, entry.name);
        if (entry.isDirectory()) stack.push(path);
        else if (entry.isFile()) {
          files += 1;
          bytes += statSync(path).size;
        }
      }
    }
    lines.push(`  ${name}/: ${files} files, ${bytes.toLocaleString('en-US')} bytes`);
  }
  return lines.join('\n');
}
