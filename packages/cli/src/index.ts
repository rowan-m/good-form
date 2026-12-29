#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, relative } from 'node:path';
import {
  correlateSessions,
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  type SessionModel,
} from '@good-form/parsers';
import { parseInternalsHtmlNode, parsePageHtmlAsDomSnapshotNode } from '@good-form/parsers/node';
import {
  diagnoseSession,
  diffMarkers,
  filterDiagnosis,
  formatDiagnosisJson,
  formatDiagnosisMarkdown,
  type FindingOwner,
  type MarkerDiff,
  type SessionDiagnosis,
  type Severity,
} from '@good-form/diagnostics';

const VALID_SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];
const VALID_OWNERS: readonly FindingOwner[] = ['site', 'browser', 'check'];

interface CliOptions {
  filePaths: string[];
  staticHtmlPaths: string[];
  staticUrls: string[];
  format: 'markdown' | 'json';
  markerIndex?: number;
  diffPair?: [number, number];
  severities: Severity[];
  owners: FindingOwner[];
  failOn?: Severity;
  includeNoise: boolean;
}

function printUsage(): void {
  console.log(`Usage: good-form <input1> [input2 ...] [options]

Analyse exported chrome://autofill-internals HTML logs, chrome://password-manager-internals
HTML logs, good-form DOM snapshot JSON files, or static HTML form pages (separately or paired).

Options:
  --html <page.html | ->     Inspect a static HTML file (or "-" for stdin) as a DOM snapshot (repeatable)
  --url <url>                Page URL label for --html or positional HTML inputs (repeatable, paired in order)
  --print-collector          Print the self-contained browser JS DOM snapshot collector snippet
  --format <markdown|json>   Output format (default: markdown)
  --marker <N>               Filter Markdown, JSON, and --fail-on output to marker index N
  --diff <A:B>               Compare marker index A against marker index B (e.g. --diff 1:2)
  --severity <list>          Filter findings by severity: error, warning, info (comma-separated or repeatable)
  --owner <list>             Filter findings by owner: site, browser, check (comma-separated or repeatable)
  --fail-on <level>          Exit with code 2 if filtered findings meet level: error, warning, or info
  --include-noise            Include hidden, empty, or CAPTCHA-only background forms
  -h, --help                 Show this help message

Exit codes:
  0  Analysis succeeded (and findings are below --fail-on threshold, if set)
  1  Invalid options, unreadable file, missing marker, or unrecognised input format
  2  Filtered findings met or exceeded the --fail-on threshold`);
}

function die(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function requireFlagValue(args: string[], idx: number, flag: string, allowDash = false): string {
  const next = args.at(idx + 1);
  if (next === undefined) {
    die(`Missing value for ${flag}.`);
  }
  if (next.startsWith('--') || (next.startsWith('-') && !(allowDash && next === '-'))) {
    die(`Missing value for ${flag}.`);
  }
  return next;
}

function parseListFlag<T extends string>(raw: string, allowed: readonly T[], flag: string): T[] {
  const parts = raw
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) {
    die(`Missing value for ${flag}. Allowed values: ${allowed.join(', ')}.`);
  }
  const out: T[] = [];
  for (const part of parts) {
    if (!allowed.includes(part as T)) {
      die(`Invalid ${flag} value "${part}". Allowed values: ${allowed.join(', ')}.`);
    }
    out.push(part as T);
  }
  return out;
}

function parseNonNegativeInt(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw.trim())) {
    die(`Invalid ${flag} value "${raw}". Use a non-negative integer.`);
  }
  return Number.parseInt(raw.trim(), 10);
}

function appendUnique<T>(target: T[], values: T[]): void {
  for (const v of values) {
    if (!target.includes(v)) target.push(v);
  }
}

function parseDiffArg(raw: string): [number, number] {
  const parts = raw.split(':');
  if (parts.length !== 2 || !/^\d+$/.test(parts[0]!) || !/^\d+$/.test(parts[1]!)) {
    die('Invalid --diff format. Use A:B with non-negative integers (e.g. --diff 1:2).');
  }
  return [Number.parseInt(parts[0]!, 10), Number.parseInt(parts[1]!, 10)];
}

const VALUE_FLAGS = new Set([
  '--format',
  '--html',
  '--url',
  '--marker',
  '--diff',
  '--severity',
  '--owner',
  '--fail-on',
]);

function applyCliFlag(args: string[], idx: number, opts: CliOptions): number {
  const arg = args.at(idx)!;
  if (arg === '--include-noise') {
    opts.includeNoise = true;
    return idx;
  }
  if (!VALUE_FLAGS.has(arg)) {
    die(`Unknown option: ${arg}`);
  }
  const val = requireFlagValue(args, idx, arg, arg === '--html');
  switch (arg) {
    case '--format':
      if (val !== 'markdown' && val !== 'json') {
        die(`Invalid --format "${val}". Use "markdown" or "json".`);
      }
      opts.format = val;
      return idx + 1;
    case '--html':
      opts.staticHtmlPaths.push(val);
      return idx + 1;
    case '--url':
      opts.staticUrls.push(val);
      return idx + 1;
    case '--marker':
      opts.markerIndex = parseNonNegativeInt(val, arg);
      return idx + 1;
    case '--diff':
      opts.diffPair = parseDiffArg(val);
      return idx + 1;
    case '--severity':
      appendUnique(opts.severities, parseListFlag(val, VALID_SEVERITIES, arg));
      return idx + 1;
    case '--owner':
      appendUnique(opts.owners, parseListFlag(val, VALID_OWNERS, arg));
      return idx + 1;
    case '--fail-on': {
      const lower = val.toLowerCase();
      if (!VALID_SEVERITIES.includes(lower as Severity)) {
        die(`Invalid --fail-on value "${val}". Allowed values: error, warning, info.`);
      }
      opts.failOn = lower as Severity;
      return idx + 1;
    }
    default:
      die(`Unknown option: ${arg}`);
  }
}

function parseCliArgs(args: string[]): CliOptions {
  const opts: CliOptions = {
    filePaths: [],
    staticHtmlPaths: [],
    staticUrls: [],
    format: 'markdown',
    severities: [],
    owners: [],
    includeNoise: false,
  };

  let i = 0;
  while (i < args.length) {
    const arg = args.at(i)!;
    if (arg.startsWith('-')) {
      i = applyCliFlag(args, i, opts) + 1;
    } else {
      opts.filePaths.push(arg);
      i += 1;
    }
  }

  return opts;
}

function readInputFile(filePath: string): string {
  try {
    if (filePath === '-') {
      return readFileSync(0, 'utf-8');
    }
    return readFileSync(filePath, 'utf-8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') die(`File not found: "${filePath}".`);
    if (code === 'EACCES') die(`Permission denied reading "${filePath}".`);
    if (code === 'EISDIR') die(`Expected a file but got a directory: "${filePath}".`);
    const detail = err instanceof Error ? err.message : String(err);
    die(`Cannot read "${filePath}": ${detail}`);
  }
}

function resolvePairedUrl(urls: string[], index: number): string | undefined {
  if (urls.length === 0) return undefined;
  if (urls.length === 1) return urls[0];
  return urls.at(index);
}

function buildDisplayFileNames(paths: string[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const p of paths) {
    if (p === '-') continue;
    const base = basename(p);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const p of paths) {
    if (p === '-') {
      labels.set(p, 'stdin.html');
      continue;
    }
    const base = basename(p);
    if ((counts.get(base) ?? 0) <= 1) {
      labels.set(p, base);
    } else {
      const rel = relative(process.cwd(), p);
      labels.set(p, rel && !rel.startsWith('..') ? rel : p);
    }
  }
  return labels;
}

function loadSessions(opts: CliOptions): SessionModel[] {
  const sessions: SessionModel[] = [];
  const fileLabels = buildDisplayFileNames([...opts.filePaths, ...opts.staticHtmlPaths]);

  for (let idx = 0; idx < opts.filePaths.length; idx += 1) {
    const fp = opts.filePaths.at(idx)!;
    const raw = readInputFile(fp);
    const pairedUrl =
      opts.staticHtmlPaths.length === 0 ? resolvePairedUrl(opts.staticUrls, idx) : undefined;
    try {
      sessions.push(
        parseInternalsHtmlNode(raw, {
          fileName: fileLabels.get(fp) ?? basename(fp),
          url: pairedUrl,
        }),
      );
    } catch (err) {
      die(err instanceof Error ? err.message : String(err));
    }
  }

  for (let idx = 0; idx < opts.staticHtmlPaths.length; idx += 1) {
    const hp = opts.staticHtmlPaths.at(idx)!;
    const raw = readInputFile(hp);
    const pairedUrl = resolvePairedUrl(opts.staticUrls, idx);
    if (hp === '-' && !raw.trim()) {
      die('No HTML received on stdin for "--html -".');
    }
    try {
      sessions.push(
        parsePageHtmlAsDomSnapshotNode(raw, {
          fileName: fileLabels.get(hp) ?? basename(hp),
          url: pairedUrl ?? (hp === '-' ? 'stdin.html' : `file://${hp}`),
        }),
      );
    } catch (err) {
      die(err instanceof Error ? err.message : String(err));
    }
  }

  return sessions;
}

function shouldFailForFindings(
  totals: SessionDiagnosis['totalFindings'],
  threshold: Severity | undefined,
): boolean {
  if (!threshold) return false;
  if (threshold === 'error') return totals.error > 0;
  if (threshold === 'warning') return totals.error + totals.warning > 0;
  return totals.error + totals.warning + totals.info > 0;
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printUsage();
    process.exit(0);
  }

  if (args.includes('--print-collector')) {
    console.log(DOM_SNAPSHOT_COLLECTOR_SCRIPT);
    process.exit(0);
  }

  const opts = parseCliArgs(args);
  if (opts.filePaths.length === 0 && opts.staticHtmlPaths.length === 0) {
    die('Please pass at least one exported log, DOM snapshot JSON, or --html page.');
  }

  const sessions = loadSessions(opts);
  const session = correlateSessions(sessions);
  const diagnosis = diagnoseSession(session);

  if (
    opts.markerIndex !== undefined &&
    !diagnosis.markers.some((m) => m.index === opts.markerIndex)
  ) {
    const available = diagnosis.markers.map((m) => `${m.index} (${m.label})`).join(', ');
    die(`Marker ${opts.markerIndex} not found. Available markers: ${available}`);
  }

  let diff: MarkerDiff | undefined;
  if (opts.diffPair) {
    const before = diagnosis.markers.find((m) => m.index === opts.diffPair![0]);
    const after = diagnosis.markers.find((m) => m.index === opts.diffPair![1]);
    if (!before || !after) {
      const available = diagnosis.markers.map((m) => `${m.index} (${m.label})`).join(', ');
      die(
        `Could not find markers ${opts.diffPair[0]} and ${opts.diffPair[1]}. Available markers: ${available}`,
      );
    }
    diff = diffMarkers(before, after);
  }

  const filtered = filterDiagnosis(diagnosis, {
    markerIndex: opts.markerIndex,
    includeNoise: opts.includeNoise,
    severities: opts.severities.length > 0 ? opts.severities : undefined,
    owners: opts.owners.length > 0 ? opts.owners : undefined,
  });

  for (const warning of filtered.warnings) {
    console.error(`Warning: ${warning}`);
  }

  if (opts.format === 'json') {
    console.log(formatDiagnosisJson(filtered, diff));
  } else {
    console.log(formatDiagnosisMarkdown(filtered, { includeNoise: opts.includeNoise, diff }));
  }

  if (shouldFailForFindings(filtered.totalFindings, opts.failOn)) {
    process.exit(2);
  }
}

main();
