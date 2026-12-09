// ============================================================================
// Token Launch Radar Entry
// Pipeline: Reads raw input snapshot -> parses & validates schema -> builds
// radar metrics & board rows -> outputs core assets (board.json, data.js) ->
// stages and validates static assets -> compiles final verifiable dossier.json.
//
// Local run command:
// mkdir -p out && MAKEFUN_OUTPUT_DIR=out node --experimental-strip-types main.ts --input ../input/snapshot.json
// ============================================================================

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// CLI Argument helper supporting `--name value` and `--name=value`
function arg(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  const flag = `--${name}`;
  for (let i = 0; i < args.length; i++) {
    const current = args[i];
    if (current === flag && i + 1 < args.length) {
      return args[i + 1];
    }
    if (current.startsWith(`${flag}=`)) {
      return current.substring(flag.length + 1);
    }
  }
  return fallback;
}

// Compact number formatter for total implied value
function formatCompact(val: number): string {
  if (isNaN(val)) return '0';
  if (val >= 1e9) return (val / 1e9).toFixed(2) + 'B';
  if (val >= 1e6) return (val / 1e6).toFixed(2) + 'M';
  if (val >= 1e3) return (val / 1e3).toFixed(2) + 'K';
  return val.toFixed(2);
}

// Recursive file copier supporting directory creation and dotfile skipping
function copyFiles(fromDir: string, toDir: string): string[] {
  const copied: string[] = [];
  if (!existsSync(fromDir)) return copied;

  function walk(currentDir: string, targetDir: string) {
    mkdirSync(targetDir, { recursive: true });
    const entries = readdirNames(currentDir);
    for (const entry of entries) {
      if (entry.startsWith('.')) continue;
      const srcPath = join(currentDir, entry);
      const destPath = join(targetDir, entry);
      const st = statSync(srcPath);
      if (st.isDirectory()) {
        walk(srcPath, destPath);
      } else if (st.isFile()) {
        copyFileSync(srcPath, destPath);
        copied.push(entry);
      }
    }
  }

  function readdirNames(dir: string): string[] {
    return readdirSync(dir);
  }

  walk(fromDir, toDir);
  return copied;
}

function main() {
  const inputArg = arg('input', '/input');
  let inputPath = inputArg;
  if (!inputPath.endsWith('.json')) {
    inputPath = join(inputPath, 'snapshot.json');
  }

  if (!existsSync(inputPath)) {
    console.error(`Error: Snapshot input not found at ${inputPath}`);
    process.exit(2);
  }

  const outDir = arg('output', process.env.MAKEFUN_OUTPUT_DIR || '/output');
  mkdirSync(outDir, { recursive: true });

  // 1. Parse snapshot and build radar
  let snapshotRaw: string;
  try {
    snapshotRaw = readFileSync(inputPath, 'utf8');
  } catch (err: any) {
    console.error(`Error reading snapshot file: ${err.message}`);
    process.exit(2);
  }

  // Guard against empty or malformed snapshots
  if (!snapshotRaw || snapshotRaw.trim().length === 0) {
    console.error(`Error: Snapshot file at ${inputPath} is empty.`);
    process.exit(1);
  }

  let snapshot: any;
  try {
    snapshot = parseSnapshot(snapshotRaw);
  } catch (err: any) {
    console.error(`Error parsing snapshot JSON: ${err.message}`);
    process.exit(1);
  }

  if (!snapshot || typeof snapshot !== 'object' || (!snapshot.protocols && !snapshot.watchlist)) {
    console.error(`Error: Malformed snapshot structure (missing expected protocols/watchlist arrays).`);
    process.exit(1);
  }

  const { board, radar } = buildRadar(snapshot);

  // Deterministic tie-breaking for board rows if implied values are equal (sort fallback: name, then chain)
  if (Array.isArray(board)) {
    board.sort((a: any, b: any) => {
      const valDiff = (b.implied_usd ?? 0) - (a.implied_usd ?? 0);
      if (valDiff !== 0) return valDiff;
      const nameDiff = (a.name || '').localeCompare(b.name || '');
      if (nameDiff !== 0) return nameDiff;
      return (a.chain || '').localeCompare(b.chain || '');
    });
  }

  // 2. Check for board issues
  const issue = boardIssue(board, snapshot);
  if (issue) {
    console.error(`Board Validation Error: ${issue}`);
    process.exit(1);
  }

  // 3. Write core assets
  const boardJsonPath = join(outDir, 'board.json');
  writeFileSync(boardJsonPath, JSON.stringify({ rows: board }) + '\n', 'utf8');

  const dataJsPath = join(outDir, 'data.js');
  writeFileSync(dataJsPath, dataScript(radar), 'utf8');

  // 4. Copy dashboard and screenshots from repo root
  const rootDir = fileURLToPath(new URL('.', import.meta.url));
  
  const dashboardSrc = join(rootDir, 'dashboard');
  const dashboardDest = join(outDir, 'dashboard');
  const copiedDashboard = copyFiles(dashboardSrc, dashboardDest);

  const screenshotsSrc = join(rootDir, 'screenshots');
  const screenshotsDest = join(outDir, 'screenshots');
  const copiedScreenshots = copyFiles(screenshotsSrc, screenshotsDest);

  // 5. Validate screenshots requirement (>= 3 screenshots and filename check)
  if (copiedScreenshots.length < 3) {
    console.error(`Error: Required at least 3 screenshots, found ${copiedScreenshots.length}`);
    process.exit(1);
  }

  const screenshotRegex = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
  for (const name of copiedScreenshots) {
    if (!screenshotRegex.test(name)) {
      console.error(`Error: Screenshot filename "${name}" fails security/format validation regex.`);
      process.exit(1);
    }
  }

  // 6. Build dossier LAST
  try {
    const dossierBytes = buildDossier(outDir, {
      text_max_bytes: 65536,
      screenshots: { max: 4, max_bytes: 524288 },
      dashboard: { max_files: 400, max_bytes: 4194304 }
    });
    writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
  } catch (err: any) {
    console.error(`Error building dossier: ${err.message}`);
    process.exit(1);
  }

  // 7. Calculate summary metrics
  const protocolsCount = snapshot.protocols.length;
  const watchlistCount = snapshot.watchlist.length;
  const boardRows = board.length;
  const liveCount = radar.live_count;
  const totalImpliedValue = radar.total_implied_usd;

  // Print two-line summary
  console.log(`Protocols: ${protocolsCount} | Watchlist: ${watchlistCount} | Board Rows: ${boardRows} | Live: ${liveCount} | Total Implied Value: ${formatCompact(totalImpliedValue)}`);
  
  const allWrittenFiles = ['board.json', 'data.js', 'dossier.json', ...copiedDashboard.map(f => `dashboard/${f}`), ...copiedScreenshots.map(f => `screenshots/${f}`)];
  console.log(`Files written (${allWrittenFiles.length}): ${allWrittenFiles.join(', ')}`);
}

main();
