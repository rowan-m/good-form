import { buildFieldDisplaySummaries } from './rules.js';
import type {
  DiffItem,
  FieldTransition,
  Finding,
  MarkerDiagnosis,
  MarkerDiff,
} from './types.js';

function findingKey(f: Finding): string {
  return `${f.ruleId}|${(f.fieldLabel ?? '').toLowerCase()}|${f.severity}`;
}

function toDiffItem(formName: string, f: Finding): DiffItem {
  return {
    ruleId: f.ruleId,
    severity: f.severity,
    formName,
    fieldLabel: f.fieldLabel,
    title: f.title,
  };
}

function countMarker(marker: MarkerDiagnosis): { error: number; warning: number; info: number } {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const form of marker.forms) {
    if (form.isBackgroundNoise) continue;
    counts.error += form.counts.error;
    counts.warning += form.counts.warning;
    counts.info += form.counts.info;
  }
  return counts;
}

export function diffMarkers(before: MarkerDiagnosis, after: MarkerDiagnosis): MarkerDiff {
  const beforeMap = new Map<string, { formName: string; finding: Finding }>();
  const afterMap = new Map<string, { formName: string; finding: Finding }>();

  for (const form of before.forms) {
    if (form.isBackgroundNoise) continue;
    for (const finding of form.findings) {
      beforeMap.set(findingKey(finding), { formName: form.displayName, finding });
    }
  }

  for (const form of after.forms) {
    if (form.isBackgroundNoise) continue;
    for (const finding of form.findings) {
      afterMap.set(findingKey(finding), { formName: form.displayName, finding });
    }
  }

  const resolved: DiffItem[] = [];
  const remaining: DiffItem[] = [];
  const added: DiffItem[] = [];

  for (const [k, v] of beforeMap) {
    if (afterMap.has(k)) {
      remaining.push(toDiffItem(v.formName, v.finding));
    } else {
      resolved.push(toDiffItem(v.formName, v.finding));
    }
  }
  for (const [k, v] of afterMap) {
    if (!beforeMap.has(k)) {
      added.push(toDiffItem(v.formName, v.finding));
    }
  }

  // Track matching field-name transitions (e.g. phone moved from JS cleared -> Filled + autocomplete)
  const beforeFields = new Map<string, { hintOk: boolean; outcome: string; state: string }>();
  for (const form of before.forms) {
    if (form.isBackgroundNoise) continue;
    for (const fs of buildFieldDisplaySummaries(form)) {
      if (!fs.field.name) continue;
      beforeFields.set(fs.field.name.toLowerCase(), {
        hintOk: fs.htmlHintOk,
        outcome: `${fs.htmlHintLabel} · ${fs.fillOutcomeLabel}`,
        state: fs.fillOutcomeState,
      });
    }
  }

  const fieldTransitions: FieldTransition[] = [];
  const seenFields = new Set<string>();
  for (const form of after.forms) {
    if (form.isBackgroundNoise) continue;
    for (const fs of buildFieldDisplaySummaries(form)) {
      const key = fs.field.name.toLowerCase();
      if (!key || seenFields.has(key)) continue;
      const prev = beforeFields.get(key);
      if (!prev) continue;
      seenFields.add(key);
      const afterOutcome = `${fs.htmlHintLabel} · ${fs.fillOutcomeLabel}`;
      if (prev.outcome !== afterOutcome) {
        const improved =
          (!prev.hintOk && fs.htmlHintOk) ||
          ((prev.state === 'error' || prev.state === 'warning') && fs.fillOutcomeState === 'ok');
        fieldTransitions.push({
          fieldName: fs.field.name,
          beforeSummary: prev.outcome,
          afterSummary: afterOutcome,
          improved,
        });
      }
    }
  }

  return {
    beforeLabel: before.label,
    afterLabel: after.label,
    beforeCounts: countMarker(before),
    afterCounts: countMarker(after),
    resolved,
    remaining,
    added,
    fieldTransitions,
  };
}
