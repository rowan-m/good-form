import type { FieldRecord, FormTimeline, MarkerBucket, SessionModel } from './types.js';

function normalizeLabelForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\*+/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compatibleInputType(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return true;
  if (a === b) return true;
  // Chrome logs <select> as select-one; some DOM sources may report select
  if (a.startsWith('select') && b.startsWith('select')) return true;
  return false;
}

function mergeFieldsIntoTarget(
  target: FormTimeline,
  incoming: FieldRecord,
  usedTargetKeys: Set<string>,
  isDomMerge: boolean,
): void {
  let existing = target.fields.find(
    (f) =>
      !usedTargetKeys.has(f.key) &&
      ((incoming.rendererId && f.rendererId === incoming.rendererId) ||
        (incoming.fieldSignature &&
          f.fieldSignature === incoming.fieldSignature &&
          (!incoming.name || !f.name || f.name === incoming.name))),
  );

  if (!existing && isDomMerge) {
    const incomingName = incoming.name.trim();
    if (incomingName) {
      existing =
        target.fields.find(
          (f) =>
            !usedTargetKeys.has(f.key) &&
            f.name.trim() === incomingName &&
            compatibleInputType(f.inputType, incoming.inputType),
        ) ??
        target.fields.find((f) => !usedTargetKeys.has(f.key) && f.name.trim() === incomingName);
    }

    if (!existing) {
      const incomingLabel = normalizeLabelForMatch(incoming.label || incoming.domNearbyLabel || '');
      if (incomingLabel) {
        existing = target.fields.find(
          (f) =>
            !usedTargetKeys.has(f.key) &&
            (!incomingName || !f.name.trim() || f.name.trim() === incomingName) &&
            normalizeLabelForMatch(f.label || f.domNearbyLabel || '') === incomingLabel &&
            compatibleInputType(f.inputType, incoming.inputType),
        );
      }
    }

    if (!existing && incoming.fieldIndex !== undefined) {
      existing = target.fields.find(
        (f) =>
          !usedTargetKeys.has(f.key) &&
          f.fieldIndex === incoming.fieldIndex &&
          !f.name.trim() &&
          !incomingName &&
          compatibleInputType(f.inputType, incoming.inputType),
      );
    }
  }

  if (!existing) {
    target.fields.push({
      ...incoming,
      linkedLabelTexts: incoming.linkedLabelTexts ? [...incoming.linkedLabelTexts] : undefined,
      brokenAriaLabelledByIds: incoming.brokenAriaLabelledByIds
        ? [...incoming.brokenAriaLabelledByIds]
        : undefined,
      heuristicMatches: [...incoming.heuristicMatches],
      fillAttempts: [...incoming.fillAttempts],
      jsModifications: [...incoming.jsModifications],
      sources: [...incoming.sources],
      rawLogIds: [...incoming.rawLogIds],
    });
    return;
  }

  usedTargetKeys.add(existing.key);

  if (
    incoming.autocompleteAttr !== undefined &&
    (existing.autocompleteAttr === undefined ||
      (!existing.autocompleteAttr && incoming.autocompleteAttr))
  ) {
    existing.autocompleteAttr = incoming.autocompleteAttr;
  }
  if (
    incoming.autocompleteAttrPresent !== undefined &&
    existing.autocompleteAttrPresent === undefined
  ) {
    existing.autocompleteAttrPresent = incoming.autocompleteAttrPresent;
  }
  if (incoming.inputType && !existing.inputType) existing.inputType = incoming.inputType;
  if (incoming.serverType && (!existing.serverType || existing.serverType === 'pending')) {
    existing.serverType = incoming.serverType;
  }
  if (incoming.allServerPredictions && !existing.allServerPredictions) {
    existing.allServerPredictions = [...incoming.allServerPredictions];
  }
  if (incoming.pmRole) existing.pmRole = incoming.pmRole;
  if (incoming.label && !existing.label) existing.label = incoming.label;
  if (incoming.name && !existing.name) existing.name = incoming.name;
  if (incoming.placeholder && !existing.placeholder) existing.placeholder = incoming.placeholder;
  if (incoming.tag && !existing.tag) existing.tag = incoming.tag;
  if (incoming.required !== undefined && existing.required === undefined) {
    existing.required = incoming.required;
  }
  if (incoming.inputMode && !existing.inputMode) existing.inputMode = incoming.inputMode;
  if (incoming.maxLength !== undefined && existing.maxLength === undefined) {
    existing.maxLength = incoming.maxLength;
  }
  if (incoming.selector && !existing.selector) existing.selector = incoming.selector;
  if (incoming.line !== undefined && existing.line === undefined) existing.line = incoming.line;
  if (incoming.outerHtmlSnippet && !existing.outerHtmlSnippet) {
    existing.outerHtmlSnippet = incoming.outerHtmlSnippet;
  }
  if (incoming.overallType && !existing.overallType) existing.overallType = incoming.overallType;
  if (incoming.htmlType && !existing.htmlType) existing.htmlType = incoming.htmlType;
  if (incoming.heuristicType && !existing.heuristicType) {
    existing.heuristicType = incoming.heuristicType;
  }

  // Merge DOM-sourced metadata
  if (incoming.domId !== undefined && existing.domId === undefined) existing.domId = incoming.domId;
  if (incoming.domName !== undefined && existing.domName === undefined)
    existing.domName = incoming.domName;
  if (incoming.hasDomId !== undefined && existing.hasDomId === undefined)
    existing.hasDomId = incoming.hasDomId;
  if (incoming.hasDomName !== undefined && existing.hasDomName === undefined) {
    existing.hasDomName = incoming.hasDomName;
  }
  if (incoming.linkedLabelTexts && !existing.linkedLabelTexts) {
    existing.linkedLabelTexts = [...incoming.linkedLabelTexts];
  }
  if (incoming.domNearbyLabel && !existing.domNearbyLabel) {
    existing.domNearbyLabel = incoming.domNearbyLabel;
  }
  if (incoming.ariaLabel && !existing.ariaLabel) existing.ariaLabel = incoming.ariaLabel;
  if (incoming.ariaLabelledBy && !existing.ariaLabelledBy) {
    existing.ariaLabelledBy = incoming.ariaLabelledBy;
  }
  if (incoming.brokenAriaLabelledByIds && !existing.brokenAriaLabelledByIds) {
    existing.brokenAriaLabelledByIds = [...incoming.brokenAriaLabelledByIds];
  }
  if (incoming.duplicateIdCount !== undefined && existing.duplicateIdCount === undefined) {
    existing.duplicateIdCount = incoming.duplicateIdCount;
  }
  if (incoming.isVisible !== undefined && existing.isVisible === undefined) {
    existing.isVisible = incoming.isVisible;
  }

  existing.heuristicMatches.push(...incoming.heuristicMatches);
  existing.fillAttempts.push(...incoming.fillAttempts);
  existing.jsModifications.push(...incoming.jsModifications);
  for (const s of incoming.sources) {
    if (!existing.sources.includes(s)) existing.sources.push(s);
  }
  for (const id of incoming.rawLogIds) {
    if (!existing.rawLogIds.includes(id)) existing.rawLogIds.push(id);
  }
}

function mergeFormMetadata(target: FormTimeline, incoming: FormTimeline): void {
  if (incoming.sourceFile && !target.sourceFile) target.sourceFile = incoming.sourceFile;
  if (incoming.pageUrl && !target.pageUrl) target.pageUrl = incoming.pageUrl;
  if (incoming.pageTitle && !target.pageTitle) target.pageTitle = incoming.pageTitle;
  if (incoming.actionUrl && !target.actionUrl) target.actionUrl = incoming.actionUrl;
  if (incoming.formName && !target.formName) target.formName = incoming.formName;
  if (incoming.formAutocompleteAttr !== undefined && target.formAutocompleteAttr === undefined) {
    target.formAutocompleteAttr = incoming.formAutocompleteAttr;
  }
  if (incoming.formRendererId !== undefined && target.formRendererId === undefined) {
    target.formRendererId = incoming.formRendererId;
    target.isSyntheticUnowned = incoming.formRendererId === '0';
  }
  if (incoming.pmParsingOutput) target.pmParsingOutput = incoming.pmParsingOutput;
}

function mergeForms(target: FormTimeline, incoming: FormTimeline): void {
  mergeFormMetadata(target, incoming);
  if (incoming.domLabels && incoming.domLabels.length > 0) {
    target.domLabels = [...(target.domLabels ?? []), ...incoming.domLabels.map((l) => ({ ...l }))];
  }
  if (incoming.devtoolsIssues && incoming.devtoolsIssues.length > 0) {
    target.devtoolsIssues = [
      ...(target.devtoolsIssues ?? []),
      ...incoming.devtoolsIssues.map((i) => ({ ...i })),
    ];
  }
  for (const frame of incoming.frames) {
    if (!target.frames.includes(frame)) target.frames.push(frame);
  }
  for (const src of incoming.sources) {
    if (!target.sources.includes(src)) target.sources.push(src);
  }
  target.abortReasons.push(...incoming.abortReasons);
  target.fillEvents.push(...incoming.fillEvents);
  target.rationalizationNotes.push(...incoming.rationalizationNotes);
  target.submissionEvents.push(...incoming.submissionEvents);

  const isDomMerge =
    target.sources.includes('dom-snapshot') || incoming.sources.includes('dom-snapshot');
  const usedTargetKeys = new Set<string>();
  for (const field of incoming.fields) {
    mergeFieldsIntoTarget(target, field, usedTargetKeys, isDomMerge);
  }
  for (const id of incoming.rawLogIds) {
    if (!target.rawLogIds.includes(id)) target.rawLogIds.push(id);
  }
}

function originsCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  if (a === 'unknown' || b === 'unknown') return true;
  return false;
}

function trimTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 0 && path.charAt(end - 1) === '/') end -= 1;
  return path.slice(0, end);
}

function normalizeComparableUrl(raw: string | undefined): string | null {
  if (!raw || raw === 'unknown' || raw === 'about:blank') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const path = trimTrailingSlashes(parsed.pathname) || '/';
      return `${parsed.origin}${path}`;
    }
    return raw;
  } catch {
    return raw;
  }
}

function pagesCompatible(existing: FormTimeline, incoming: FormTimeline): boolean {
  if (!originsCompatible(existing.origin, incoming.origin)) return false;
  const urlA = normalizeComparableUrl(existing.pageUrl);
  const urlB = normalizeComparableUrl(incoming.pageUrl);
  if (urlA && urlB && urlA !== urlB) return false;
  if (
    existing.sources.includes('dom-snapshot') &&
    incoming.sources.includes('dom-snapshot') &&
    existing.sourceFile &&
    incoming.sourceFile &&
    existing.sourceFile !== incoming.sourceFile
  ) {
    return false;
  }
  return true;
}

function namespaceSessionRawLogs(session: SessionModel, prefix: string): SessionModel {
  const remap = (id: string): string => `${prefix}:${id}`;
  const rawLogs: SessionModel['rawLogs'] = Object.fromEntries(
    Object.entries(session.rawLogs).map(([id, entry]) => {
      const newId = remap(id);
      return [newId, { ...entry, id: newId }];
    }),
  );
  const markers: MarkerBucket[] = session.markers.map((m) => ({
    ...m,
    forms: m.forms.map((form) => ({
      ...form,
      abortReasons: form.abortReasons.map((a) => ({ ...a, rawLogId: remap(a.rawLogId) })),
      fillEvents: form.fillEvents.map((e) => ({ ...e, rawLogId: remap(e.rawLogId) })),
      rationalizationNotes: form.rationalizationNotes.map((n) => ({
        ...n,
        rawLogId: remap(n.rawLogId),
      })),
      submissionEvents: form.submissionEvents.map((e) => ({ ...e, rawLogId: remap(e.rawLogId) })),
      pmParsingOutput: form.pmParsingOutput
        ? { ...form.pmParsingOutput, rawLogId: remap(form.pmParsingOutput.rawLogId) }
        : undefined,
      fields: form.fields.map((field) => ({
        ...field,
        heuristicMatches: field.heuristicMatches.map((h) => ({
          ...h,
          rawLogId: remap(h.rawLogId),
        })),
        fillAttempts: field.fillAttempts.map((a) => ({ ...a, rawLogId: remap(a.rawLogId) })),
        jsModifications: field.jsModifications.map((j) => ({ ...j, rawLogId: remap(j.rawLogId) })),
        rawLogIds: field.rawLogIds.map(remap),
      })),
      rawLogIds: form.rawLogIds.map(remap),
    })),
  }));
  return { ...session, markers, rawLogs };
}

function scoreDomFormMatch(existing: FormTimeline, incoming: FormTimeline): number {
  if (!pagesCompatible(existing, incoming)) return 0;
  if (existing.isSyntheticUnowned !== incoming.isSyntheticUnowned) return 0;

  let score = 0;
  if (existing.isSyntheticUnowned && incoming.isSyntheticUnowned) {
    score += 5;
  }
  if (existing.formName && incoming.formName && existing.formName === incoming.formName) {
    score += 100;
  }

  const existingNames = new Set(existing.fields.map((f) => f.name.trim()).filter(Boolean));
  for (const f of incoming.fields) {
    const n = f.name.trim();
    if (n && existingNames.has(n)) score += 10;
  }

  const existingLabels = new Set(
    existing.fields
      .map((f) => normalizeLabelForMatch(f.label || f.domNearbyLabel || ''))
      .filter(Boolean),
  );
  for (const f of incoming.fields) {
    const l = normalizeLabelForMatch(f.label || f.domNearbyLabel || '');
    if (l && existingLabels.has(l)) score += 4;
  }

  if (existing.fields.length > 0 && existing.fields.length === incoming.fields.length) {
    score += 3;
  }

  return score;
}

/**
 * Correlate 1 or more parsed sessions (e.g. autofill-internals, password-manager-internals,
 * and/or a live DOM + DevTools snapshot) into a single unified SessionModel.
 */
export function correlateSessions(sessions: SessionModel[]): SessionModel {
  if (sessions.length === 0) {
    return {
      metadata: { sources: [], fileNames: [] },
      markers: [],
      rawLogs: {},
      warnings: [],
    };
  }
  if (sessions.length === 1) return sessions[0]!;

  // Process browser internals logs before DOM snapshots so renderer IDs and signatures anchor forms.
  const orderedSessions = [...sessions]
    .sort((a, b) => {
      const aDomOnly = a.metadata.sources.length === 1 && a.metadata.sources[0] === 'dom-snapshot';
      const bDomOnly = b.metadata.sources.length === 1 && b.metadata.sources[0] === 'dom-snapshot';
      if (aDomOnly === bDomOnly) return 0;
      return aDomOnly ? 1 : -1;
    })
    .map((s, idx) => namespaceSessionRawLogs(s, `s${idx}`));

  const sources = new Set(orderedSessions.flatMap((s) => s.metadata.sources));
  const fileNames = sessions.flatMap((s) => s.metadata.fileNames);
  const firstMeta = orderedSessions[0]!.metadata;
  const rawLogs: SessionModel['rawLogs'] = {};
  const warnings: string[] = [];

  for (const s of orderedSessions) {
    Object.assign(rawLogs, s.rawLogs);
    warnings.push(...s.warnings);
  }

  const markerMap = new Map<number, MarkerBucket>();
  for (const s of orderedSessions) {
    const isDomSession =
      s.metadata.sources.length === 1 && s.metadata.sources[0] === 'dom-snapshot';

    for (const m of s.markers) {
      let targetIndex = m.index;
      let targetLabel = m.label;
      // If a DOM snapshot has default markerIndex 0 while internals captured numbered markers
      // (no marker 0), pair it into the best-matching marker bucket when forms/origins overlap.
      if (isDomSession && m.index === 0 && !markerMap.has(0) && markerMap.size >= 1) {
        let bestBucket: MarkerBucket | undefined;
        let bestScore = -1;
        for (const candidate of markerMap.values()) {
          let bucketScore = 0;
          let originOverlap = false;
          for (const df of m.forms) {
            for (const ef of candidate.forms) {
              if (originsCompatible(ef.origin, df.origin)) originOverlap = true;
              bucketScore += scoreDomFormMatch(ef, df);
            }
          }
          if (originOverlap && bucketScore > bestScore) {
            bestScore = bucketScore;
            bestBucket = candidate;
          }
        }
        if (bestBucket) {
          targetIndex = bestBucket.index;
        } else if (targetLabel === 'Initial capture') {
          targetLabel = 'DOM snapshot';
        }
      }

      let bucket = markerMap.get(targetIndex);
      if (!bucket) {
        bucket = { index: targetIndex, label: targetLabel, forms: [] };
        markerMap.set(targetIndex, bucket);
      }

      const matchedInBucket = new Set<FormTimeline>();

      for (const form of m.forms) {
        let match = bucket.forms.find(
          (existing) =>
            pagesCompatible(existing, form) &&
            ((form.formSignature && existing.formSignature === form.formSignature) ||
              (form.formRendererId !== undefined &&
                existing.formRendererId === form.formRendererId &&
                form.formRendererId !== '0')),
        );

        if (!match && (isDomSession || form.sources.includes('dom-snapshot'))) {
          let bestScore = 0;
          for (const existing of bucket.forms) {
            if (matchedInBucket.has(existing)) continue;
            if (existing.sources.includes('dom-snapshot')) continue;
            const sc = scoreDomFormMatch(existing, form);
            if (sc > bestScore) {
              bestScore = sc;
              match = existing;
            }
          }
          if (match) matchedInBucket.add(match);
        }

        if (match) {
          mergeForms(match, form);
        } else {
          bucket.forms.push({
            ...form,
            id: `m${targetIndex}-f${bucket.forms.length + 1}`,
            markerIndex: targetIndex,
            markerLabel: bucket.label,
            frames: [...form.frames],
            sources: [...form.sources],
            abortReasons: [...form.abortReasons],
            fillEvents: [...form.fillEvents],
            rationalizationNotes: [...form.rationalizationNotes],
            submissionEvents: [...form.submissionEvents],
            domLabels: form.domLabels ? form.domLabels.map((l) => ({ ...l })) : undefined,
            devtoolsIssues: form.devtoolsIssues
              ? form.devtoolsIssues.map((i) => ({ ...i }))
              : undefined,
            fields: form.fields.map((f) => ({
              ...f,
              linkedLabelTexts: f.linkedLabelTexts ? [...f.linkedLabelTexts] : undefined,
              brokenAriaLabelledByIds: f.brokenAriaLabelledByIds
                ? [...f.brokenAriaLabelledByIds]
                : undefined,
              heuristicMatches: [...f.heuristicMatches],
              fillAttempts: [...f.fillAttempts],
              jsModifications: [...f.jsModifications],
              sources: [...f.sources],
              rawLogIds: [...f.rawLogIds],
            })),
            rawLogIds: [...form.rawLogIds],
          });
        }
      }
    }
  }

  const markers = Array.from(markerMap.values()).sort((a, b) => a.index - b.index);

  return {
    metadata: {
      sources: Array.from(sources),
      chromeVersion:
        firstMeta.chromeVersion ??
        orderedSessions.find((s) => s.metadata.chromeVersion)?.metadata.chromeVersion,
      revision:
        firstMeta.revision ?? orderedSessions.find((s) => s.metadata.revision)?.metadata.revision,
      userAgent:
        firstMeta.userAgent ??
        orderedSessions.find((s) => s.metadata.userAgent)?.metadata.userAgent,
      appLocale:
        firstMeta.appLocale ??
        orderedSessions.find((s) => s.metadata.appLocale)?.metadata.appLocale,
      fileNames,
    },
    markers,
    rawLogs,
    warnings,
  };
}
