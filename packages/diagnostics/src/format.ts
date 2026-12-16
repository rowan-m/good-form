import { buildFieldDisplaySummaries } from './rules.js';
import type { MarkerDiff, SessionDiagnosis } from './types.js';

export interface FormatMarkdownOptions {
  includeNoise?: boolean;
  markerIndex?: number;
  diff?: MarkerDiff;
}

export function formatDiagnosisMarkdown(
  diagnosis: SessionDiagnosis,
  options: FormatMarkdownOptions = {},
): string {
  const lines: string[] = [];
  lines.push('# Chrome Autofill Diagnostic Summary');
  lines.push('');

  const metaParts: string[] = [];
  if (diagnosis.metadata.chromeVersion) {
    metaParts.push(`Chrome ${diagnosis.metadata.chromeVersion}`);
  }
  if (diagnosis.metadata.appLocale) {
    metaParts.push(`Locale: ${diagnosis.metadata.appLocale}`);
  }
  if (diagnosis.metadata.sources.length > 0) {
    metaParts.push(`Logs: ${diagnosis.metadata.sources.join(', ')}`);
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' | '));
    lines.push('');
  }

  lines.push(
    `**Findings:** ${diagnosis.totalFindings.error} error(s), ${diagnosis.totalFindings.warning} warning(s), ${diagnosis.totalFindings.info} info`,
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

  const targetMarkers =
    options.markerIndex !== undefined
      ? diagnosis.markers.filter((m) => m.index === options.markerIndex)
      : diagnosis.markers;

  for (const marker of targetMarkers) {
    const visibleForms = options.includeNoise
      ? marker.forms
      : marker.forms.filter((f) => !f.isBackgroundNoise);
    if (visibleForms.length === 0) continue;

    lines.push(`## ${marker.label}`);
    lines.push('');

    for (const fd of visibleForms) {
      const stageStrip = fd.stages.map((s) => `${s.label}: ${s.detail}`).join(' | ');
      lines.push(`### ${fd.displayName} (${fd.form.origin})`);
      lines.push(`_${stageStrip}_`);
      lines.push('');

      if (fd.findings.length === 0) {
        lines.push('No issues detected.');
        lines.push('');
      } else {
        for (const finding of fd.findings) {
          const ownerTag =
            finding.owner === 'site'
              ? 'Site fix'
              : finding.owner === 'browser'
                ? 'Browser behaviour'
                : 'Check';
          lines.push(
            `- **[${finding.severity.toUpperCase()} · ${ownerTag}] ${finding.title}**`,
          );
          lines.push(`  ${finding.explanation}`);
          if (finding.fixSnippet) {
            lines.push('  ```html');
            for (const sl of finding.fixSnippet.split('\n')) {
              lines.push(`  ${sl}`);
            }
            lines.push('  ```');
          }
          lines.push(`  Docs: ${finding.docUrl}`);
        }
        lines.push('');
      }

      const fields = buildFieldDisplaySummaries(fd);
      if (fields.length > 0) {
        lines.push('| Field | HTML hint | Chrome guess | Fill outcome |');
        lines.push('| --- | --- | --- | --- |');
        for (const fs of fields) {
          const baseName = fs.field.label || fs.field.name || `Field ${fs.field.fieldIndex ?? ''}`;
          const name = !fs.field.name.trim()
            ? `${baseName} (no id/name)`
            : fs.field.hasDomId && fs.field.hasDomName === false
              ? `${baseName} (id only, no name)`
              : baseName;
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
