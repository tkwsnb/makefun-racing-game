// VELOCITY LOOP — top-down 2D circuit racer entry for make.fun "Make the best racing game".
// Copies the static offline game/ bundle and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output)
// and generates dossier.json using the unchanged vendored makefun-game.ts library.
//
// Play locally:  node serve.ts  ->  http://localhost:8080
// Build dossier: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function stageOutputFiles(srcRoot: string, dstRoot: string): void {
  mkdirSync(dstRoot, { recursive: true });
  cpSync(join(srcRoot, 'game'), join(dstRoot, 'game'), { recursive: true });
  const shotsOut = join(dstRoot, 'screenshots');
  mkdirSync(shotsOut, { recursive: true });
  const shotsSrc = join(srcRoot, 'screenshots');
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsOut, { recursive: true });
  }
}

function collectDossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (n: number): string => n.toLocaleString('en-US');
  const getCap = (key: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${key}`];

  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };

  const readEntries = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      issues.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const treeDir = join(dir, root);
  const maxEntries = getCap('max_files') ?? Infinity;
  const maxTreeBytes = getCap('max_bytes') ?? Infinity;
  const maxPathBytes = getCap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeDir)) {
    issues.push(`dossier: ${root}/ is missing or not a directory`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    const longPaths: string[] = [];
    let entryCount = 0;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curPath = rel === '' ? treeDir : join(treeDir, rel);
      const label = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of readEntries(curPath, label)) {
        const sub = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const byteLen = Buffer.byteLength(sub);
        if (byteLen > maxPathBytes) {
          longPaths.push(`dossier cap: ${root}/${sub} path is ${fmt(byteLen)} bytes (max ${fmt(maxPathBytes)})`);
        }
        entryCount++;
        const st = lstatSync(join(treeDir, sub));
        if (st.isDirectory()) {
          dirs.push(sub);
          stack.push(sub);
        } else if (st.isFile()) {
          files.push({ path: sub, bytes: st.size });
        } else {
          issues.push(`dossier: ${root}/${sub} must be a regular file or directory`);
        }
      }
    }

    issues.push(...longPaths.slice(0, 5));
    if (entryCount > maxEntries) {
      issues.push(`dossier cap: ${root}/ has ${fmt(entryCount)} entries (max ${fmt(maxEntries)})`);
    }
    const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
    if (totalBytes > maxTreeBytes) {
      issues.push(`dossier cap: ${root}/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)})`);
    }
    const indexEntry = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html') || !indexEntry) {
      issues.push(`dossier: ${root}/index.html is missing or not a regular file`);
    } else if (indexEntry.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: ${root}/index.html is ${fmt(indexEntry.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDir(shotsDir)) {
    issues.push('dossier: screenshots/ directory is missing');
  } else {
    const names = readEntries(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) issues.push('dossier: screenshots/ contains no images');
    if (names.length > maxShots) {
      issues.push(`dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)})`);
    }
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      const p = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const size = lstatSync(p).size;
      if (size > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const header = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, header, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = header.equals(pngSig);
      const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      if (!isPng && !isJpeg) {
        issues.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
      }
    }
  }

  return issues;
}

stageOutputFiles(repoRoot, outputDir);

try {
  const dossierJson = buildDossier(outputDir, DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossierJson);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const problems = collectDossierRefusals(outputDir, 'game', DOSSIER_CAPS);
  if (problems.length === 0) {
    console.error(`main.ts: failed to write dossier.json: ${err.message}`);
  } else {
    console.error(
      [
        `main.ts: buildDossier refused VELOCITY LOOP output (${problems.length} issue(s)):`,
        ...problems.map((line) => `  ${line}`),
        `(first error: ${err.message})`,
      ].join('\n'),
    );
  }
  process.exitCode = 1;
}
