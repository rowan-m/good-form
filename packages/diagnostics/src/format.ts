import { buildFieldDisplaySummaries, filterDiagnosis } from './rules.js';
import type { DiagnosisFilterOptions, Finding, MarkerDiff, SessionDiagnosis } from './types.js';

export interface FormatMarkdownOptions extends DiagnosisFilterOptions {
  diff?: MarkerDiff;
}

function formatFindingBlock(finding: Finding): string[] {
  const out: string[] = [];
  let ownerTag = 'Check';
  if (finding.owner === 'site') ownerTag = 'Site fix';
  else if (finding.owner === 'browser') ownerTag = 'Browser behaviour';

  out.push(`- **[${finding.severity.toUpperCase()} · ${ownerTag}] ${finding.title}**`);
  out.push(`  ${finding.explanation}`);
  if (finding.problemSummary) {
    const locParts: string[] = [];
    if (finding.selector) locParts.push(`\`${finding.selector}\``);
    if (finding.line !== undefined) locParts.push(`line ${finding.line}`);
    const locSuffix = locParts.length > 0 ? ` (${locParts.join(' · ')})` : '';
    out.push(`  - **Problem:** ${finding.problemSummary}${locSuffix}`);
  } else if (finding.selector || finding.line !== undefined) {
    const locParts: string[] = [];
    if (finding.selector) locParts.push(`\`${finding.selector}\``);
    if (finding.line !== undefined) locParts.push(`line ${finding.line}`);
    out.push(`  - **Target:** ${locParts.join(' · ')}`);
  }
  const currentCode = finding.matchedHtml || finding.observedCode;
  if (currentCode && !currentCode.includes('\n')) {
    const codeLabel = finding.matchedHtml ? 'Current HTML' : 'Observed';
    out.push(`  - **${codeLabel}:** \`${currentCode}\``);
  }
  if (finding.fixSnippet) {
    const trimmedSnippet = finding.fixSnippet.trimStart();
    const fenceLang =
      trimmedSnippet.startsWith('//') ||
      trimmedSnippet.startsWith('form.') ||
      trimmedSnippet.startsWith('input.')
        ? 'js'
        : 'html';
    const fixHeading = finding.fixSummary ? `**Fix:** ${finding.fixSummary}` : '**Fix:**';
    out.push(`  - ${fixHeading}`);
    out.push(`    \`\`\`${fenceLang}`);
    for (const sl of finding.fixSnippet.split('\n')) {
      out.push(`    ${sl}`);
    }
    out.push('    ```');
  }
  out.push(`  - **Docs:** ${finding.docUrl}`);
  return out;
}

export function formatDiagnosisMarkdown(
  diagnosis: SessionDiagnosis,
  options: FormatMarkdownOptions = {},
): string {
  const effective = filterDiagnosis(diagnosis, {
    markerIndex: options.markerIndex,
    includeNoise: options.includeNoise,
    severities: options.severities,
    owners: options.owners,
  });

  const lines: string[] = [];
  lines.push('# Chrome Autofill Diagnostic Summary');
  lines.push('');

  const metaParts: string[] = [];
  if (effective.metadata.chromeVersion) {
    metaParts.push(`Chrome ${effective.metadata.chromeVersion}`);
  }
  if (effective.metadata.appLocale) {
    metaParts.push(`Locale: ${effective.metadata.appLocale}`);
  }
  if (effective.metadata.sources.length > 0) {
    metaParts.push(`Logs: ${effective.metadata.sources.join(', ')}`);
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' | '));
    lines.push('');
  }

  for (const warning of effective.warnings) {
    lines.push(`> **Warning:** ${warning}`);
    lines.push('');
  }

  lines.push(
    `**Findings:** ${effective.totalFindings.error} error(s), ${effective.totalFindings.warning} warning(s), ${effective.totalFindings.info} info`,
  );
  lines.push('');

  if (options.diff) {
    const d = options.diff;
    lines.push(`## Comparison: ${d.beforeLabel} -> ${d.afterLabel}`);
    lines.push('');
    lines.push(
      `- **Resolved:** ${d.resolved.length} | **Remaining:** ${d.remaining.length} | **New:** ${d.added.length}`,
    );
    for (const item of d.resolved) {
      lines.push(`  - [Resolved] ${item.formName}: ${item.title}`);
    }
    for (const item of d.added) {
      lines.push(`  - [New ${item.severity}] ${item.formName}: ${item.title}`);
    }
    if (d.fieldTransitions.length > 0) {
      lines.push('');
      lines.push('### Field changes');
      for (const ft of d.fieldTransitions) {
        lines.push(`- \`${ft.fieldName}\`: ${ft.beforeSummary} -> ${ft.afterSummary}`);
      }
    }
    lines.push('');
  }

  for (const marker of effective.markers) {
    if (marker.forms.length === 0) continue;

    lines.push(`## ${marker.label}`);
    lines.push('');

    for (const fd of marker.forms) {
      const stageStrip = fd.stages.map((s) => `${s.label}: ${s.detail}`).join(' | ');
      lines.push(`### ${fd.displayName} (${fd.pageLabel})`);
      lines.push(`_${stageStrip}_`);
      lines.push('');

      if (fd.findings.length === 0) {
        lines.push('No issues detected.');
        lines.push('');
      } else {
        for (const finding of fd.findings) {
          lines.push(...formatFindingBlock(finding));
        }
        lines.push('');
      }

      const fields = buildFieldDisplaySummaries(fd);
      if (fields.length > 0) {
        lines.push('| Field | HTML hint | Chrome guess | Fill outcome |');
        lines.push('| --- | --- | --- | --- |');
        for (const fs of fields) {
          const baseName = fs.field.label || fs.field.name || `Field ${fs.field.fieldIndex ?? ''}`;
          let name = baseName;
          if (!fs.field.name.trim()) {
            name = `${baseName} (no id/name)`;
          } else if (fs.field.hasDomId && fs.field.hasDomName === false) {
            name = `${baseName} (id only, no name)`;
          }
          lines.push(
            `| ${name} | ${fs.htmlHintLabel} | ${fs.chromeGuessLabel} | ${fs.fillOutcomeLabel} |`,
          );
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}

export function formatDiagnosisJson(diagnosis: SessionDiagnosis, diff?: MarkerDiff): string {
  return JSON.stringify(diff ? { diagnosis, diff } : diagnosis, null, 2);
}
