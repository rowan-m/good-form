#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import {
  correlateSessions,
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  type SessionModel,
} from '@good-form/parsers';
import { parseInternalsHtmlNode, parsePageHtmlAsDomSnapshotNode } from '@good-form/parsers/node';
import {
  diagnoseSession,
  diffMarkers,
  formatDiagnosisJson,
  formatDiagnosisMarkdown,
} from '@good-form/diagnostics';

function printUsage(): void {
  console.log(`Usage: good-form <input1> [input2 ...] [options]

Analyse exported chrome://autofill-internals HTML logs, chrome://password-manager-internals
HTML logs, and/or good-form DOM + DevTools FormIssues JSON snapshots (separately or paired).

Options:
  --html <page.html>         Inspect a static HTML page directly as a DOM snapshot (repeatable)
  --url <url>                Origin/URL label when inspecting static --html pages
  --print-collector          Print the self-contained browser JS DOM snapshot collector snippet
  --format <markdown|json>   Output format (default: markdown)
  --marker <N>               Filter output to marker index N
  --diff <A:B>               Compare marker index A against marker index B (e.g. --diff 1:2)
  --include-noise            Include hidden/empty background forms
  -h, --help                 Show this help message`);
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

  const filePaths: string[] = [];
  const staticHtmlPaths: string[] = [];
  let staticUrl: string | undefined;
  let format: 'markdown' | 'json' = 'markdown';
  let markerIndex: number | undefined;
  let diffPair: [number, number] | undefined;
  let includeNoise = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--format' && args[i + 1]) {
      const val = args[++i]!;
      if (val !== 'markdown' && val !== 'json') {
        console.error(`Invalid --format "${val}". Use "markdown" or "json".`);
        process.exit(1);
      }
      format = val;
    } else if (arg === '--html' && args[i + 1]) {
      staticHtmlPaths.push(args[++i]!);
    } else if (arg === '--url' && args[i + 1]) {
      staticUrl = args[++i]!;
    } else if (arg === '--marker' && args[i + 1]) {
      markerIndex = Number(args[++i]!);
    } else if (arg === '--diff' && args[i + 1]) {
      const parts = args[++i]!.split(':').map(Number);
      if (parts.length !== 2 || parts.some(Number.isNaN)) {
        console.error('Invalid --diff format. Use A:B (e.g. --diff 1:2).');
        process.exit(1);
      }
      diffPair = [parts[0]!, parts[1]!];
    } else if (arg === '--include-noise') {
      includeNoise = true;
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}`);
      process.exit(1);
    } else {
      filePaths.push(arg);
    }
  }

  if (filePaths.length === 0 && staticHtmlPaths.length === 0) {
    console.error('Please pass at least one exported log, DOM snapshot JSON, or --html page.');
    process.exit(1);
  }

  const sessions: SessionModel[] = [];
  for (const fp of filePaths) {
    sessions.push(
      parseInternalsHtmlNode(readFileSync(fp, 'utf-8'), {
        fileName: basename(fp),
      }),
    );
  }
  for (const hp of staticHtmlPaths) {
    sessions.push(
      parsePageHtmlAsDomSnapshotNode(readFileSync(hp, 'utf-8'), {
        fileName: basename(hp),
        url: staticUrl ?? `file://${hp}`,
      }),
    );
  }

  const session = correlateSessions(sessions);
  const diagnosis = diagnoseSession(session);

  let diff;
  if (diffPair) {
    const before = diagnosis.markers.find((m) => m.index === diffPair[0]);
    const after = diagnosis.markers.find((m) => m.index === diffPair[1]);
    if (!before || !after) {
      const available = diagnosis.markers.map((m) => `${m.index} (${m.label})`).join(', ');
      console.error(
        `Could not find markers ${diffPair[0]} and ${diffPair[1]}. Available markers: ${available}`,
      );
      process.exit(1);
      return;
    }
    diff = diffMarkers(before, after);
  }

  if (format === 'json') {
    console.log(formatDiagnosisJson(diagnosis, diff));
  } else {
    console.log(formatDiagnosisMarkdown(diagnosis, { includeNoise, markerIndex, diff }));
  }
}

main();
