import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');
const cliBin = join(__dirname, '../dist/index.js');
const afFixture = join(repoRoot, 'packages/parsers/test/fixtures/autofill-internals-sample.html');
const pwmFixture = join(
  repoRoot,
  'packages/parsers/test/fixtures/password-manager-internals-sample.html',
);
const goodSample = join(repoRoot, 'samples/address-good.html');
const brokenSample = join(repoRoot, 'samples/broken-labels-and-ids.html');

function runCli(args: string[], input?: string) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repoRoot,
    encoding: 'utf-8',
    input,
  });
}

describe('@good-form/cli', () => {
  it('ships an executable dist/index.js entrypoint that runs directly and shows usage help', () => {
    accessSync(cliBin, constants.X_OK);
    const out = execFileSync(cliBin, ['--help'], { cwd: repoRoot, encoding: 'utf-8' });
    expect(out).toContain('Usage: good-form');
    expect(out).toContain('--fail-on');
    expect(out).toContain('--owner');
    expect(out).toContain('Exit codes:');
  });

  it('pairs repeated --html and --url flags across multi-page flows and emits agent-ready JSON', () => {
    const res = runCli([
      '--html',
      brokenSample,
      '--url',
      'https://shop.example/step1',
      '--html',
      goodSample,
      '--url',
      'https://shop.example/step2',
      '--format',
      'json',
    ]);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      markers: {
        forms: { pageLabel: string; form: { sourceFile?: string; pageUrl?: string } }[];
      }[];
      findings: { sourceFile?: string; pageUrl?: string; selector?: string; line?: number }[];
    };

    const forms = parsed.markers[0]!.forms;
    expect(forms).toHaveLength(2);
    expect(forms.map((f) => f.pageLabel).sort()).toEqual([
      'https://shop.example/step1',
      'https://shop.example/step2',
    ]);
    expect(parsed.findings.length).toBeGreaterThanOrEqual(1);
    expect(parsed.findings[0]!.sourceFile).toBe('broken-labels-and-ids.html');
    expect(parsed.findings[0]!.pageUrl).toBe('https://shop.example/step1');
    expect(parsed.findings[0]!.selector).toBeTruthy();
    expect(parsed.findings[0]!.line).toBeTypeOf('number');
  });

  it('filters Markdown and JSON accurately with --marker, --severity, --owner, and rejects missing markers', () => {
    const cleanMarkerMd = runCli([afFixture, pwmFixture, '--marker', '2']);
    expect(cleanMarkerMd.status).toBe(0);
    expect(cleanMarkerMd.stdout).toContain('**Findings:** 0 error(s), 0 warning(s), 0 info');
    expect(cleanMarkerMd.stdout).toContain('No issues detected.');

    const cleanMarkerJson = runCli([afFixture, pwmFixture, '--marker', '2', '--format', 'json']);
    expect(cleanMarkerJson.status).toBe(0);
    const cleanObj = JSON.parse(cleanMarkerJson.stdout) as {
      markers: { index: number }[];
      totalFindings: { error: number; warning: number; info: number };
      findings: unknown[];
    };
    expect(cleanObj.markers).toHaveLength(1);
    expect(cleanObj.markers[0]!.index).toBe(2);
    expect(cleanObj.totalFindings).toEqual({ error: 0, warning: 0, info: 0 });
    expect(cleanObj.findings).toHaveLength(0);

    const ownerFiltered = runCli([
      afFixture,
      pwmFixture,
      '--marker',
      '1',
      '--owner',
      'site',
      '--severity',
      'error',
      '--format',
      'json',
    ]);
    expect(ownerFiltered.status).toBe(0);
    const ownerObj = JSON.parse(ownerFiltered.stdout) as {
      findings: { owner: string; severity: string }[];
      totalFindings: { error: number; warning: number; info: number };
    };
    expect(ownerObj.findings.length).toBeGreaterThan(0);
    expect(ownerObj.findings.every((f) => f.owner === 'site' && f.severity === 'error')).toBe(true);
    expect(ownerObj.totalFindings.warning).toBe(0);

    const missingMarker = runCli([afFixture, '--marker', '99']);
    expect(missingMarker.status).toBe(1);
    expect(missingMarker.stderr).toContain('Marker 99 not found');
    expect(missingMarker.stderr).toContain('Available markers:');
  });

  it('supports --fail-on exit code 2, stdin --html -, --diff, and clean error/0-form handling', () => {
    const passClean = runCli(['--html', goodSample, '--fail-on', 'warning']);
    expect(passClean.status).toBe(0);

    const failOnErr = runCli(['--html', brokenSample, '--fail-on', 'error']);
    expect(failOnErr.status).toBe(2);

    const stdinRes = runCli(
      ['--html', '-', '--url', 'https://stdin.example/checkout', '--format', 'json'],
      '<form id="s"><label>Name</label><input type="text" /></form>',
    );
    expect(stdinRes.status).toBe(0);
    const stdinObj = JSON.parse(stdinRes.stdout) as {
      findings: { pageUrl?: string }[];
    };
    expect(stdinObj.findings.length).toBeGreaterThan(0);
    expect(stdinObj.findings[0]!.pageUrl).toBe('https://stdin.example/checkout');

    const diffRes = runCli([afFixture, pwmFixture, '--diff', '1:2', '--format', 'json']);
    expect(diffRes.status).toBe(0);
    const diffObj = JSON.parse(diffRes.stdout) as {
      diagnosis: { totalFindings: { error: number } };
      diff: { resolved: unknown[] };
    };
    expect(diffObj.diff.resolved.length).toBeGreaterThanOrEqual(4);

    // Missing file produces a clean 1-line error with zero stack trace
    const missing = runCli(['--html', 'does-not-exist-99999.html']);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('File not found');
    expect(missing.stderr).not.toContain('at Object.');
    expect(missing.stderr).not.toContain('node:fs');

    // Missing flag value prints clean error instead of Unknown option
    const missingVal = runCli(['--html', goodSample, '--format']);
    expect(missingVal.status).toBe(1);
    expect(missingVal.stderr).toContain('Missing value for --format');

    // 0-form SPA page emits a clear warning to stderr and JSON warnings
    const emptyRes = runCli(
      ['--html', '-', '--format', 'json'],
      '<html><body><div id="root"></div></body></html>',
    );
    expect(emptyRes.status).toBe(0);
    expect(emptyRes.stderr).toContain('No forms or form controls were found');
    const emptyObj = JSON.parse(emptyRes.stdout) as { warnings: string[] };
    expect(emptyObj.warnings).toHaveLength(1);
  });
});
