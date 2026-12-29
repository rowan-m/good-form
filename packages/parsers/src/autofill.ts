import { cleanText, extractOrigin, normalizeSignature } from './dom.js';
import type {
  FieldFillAttempt,
  FieldRecord,
  FormTimeline,
  HeuristicMatch,
  MarkerBucket,
  RawLogEntry,
  SessionModel,
} from './types.js';
import { extractVersionInfo } from './detect.js';

interface ParsedIdentifiers {
  rendererId?: string;
  hostFrame?: string;
  hostOrigin?: string;
  hostFormRendererId?: string;
}

function parseIdentifiers(text: string): ParsedIdentifiers {
  const out: ParsedIdentifiers = {};
  const rid = text.match(/\brenderer id:\s*(\d+)/i);
  if (rid?.[1]) out.rendererId = rid[1];

  const hf = text.match(/host frame:\s*([A-F0-9]+)(?:\s*\(([^)]+)\))?/i);
  if (hf?.[1]) out.hostFrame = hf[1];
  if (hf?.[2]) out.hostOrigin = extractOrigin(hf[2]);

  const hfr = text.match(/host form renderer id:\s*(\d+)/i);
  if (hfr?.[1]) out.hostFormRendererId = hfr[1];

  return out;
}

function parseTypeSummary(typeText: string): {
  overallType?: string;
  heuristicType?: string;
  serverType?: string;
  htmlType?: string;
} {
  const trimmed = typeText.trim();
  if (!trimmed) return {};
  const overallMatch = trimmed.match(/^([A-Z0-9_]+)/);
  const overallType = overallMatch?.[1];
  const heuristicMatch = trimmed.match(/regex heuristic:\s*([A-Z0-9_]+)/i);
  const serverMatch = trimmed.match(/server:\s*(\[[^\]]+\]|[^,)]+)/i);
  const htmlMatch = trimmed.match(/html:\s*([A-Z0-9_]+)/i);
  return {
    overallType,
    heuristicType: heuristicMatch?.[1]?.trim(),
    serverType: serverMatch?.[1]?.trim(),
    htmlType: htmlMatch?.[1]?.trim(),
  };
}

function getDirectRows(table: Element): Element[] {
  const rows: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'tr') {
      rows.push(child);
    } else if (tag === 'tbody' || tag === 'thead' || tag === 'tfoot') {
      for (const grand of Array.from(child.children)) {
        if (grand.tagName.toLowerCase() === 'tr') rows.push(grand);
      }
    }
  }
  return rows;
}

function parseFieldTable(fieldTable: Element, fieldIndex: number, rawLogId: string): FieldRecord {
  const kv = new Map<string, string>();
  for (const row of getDirectRows(fieldTable)) {
    const cells = Array.from(row.children).filter((c) => c.tagName.toLowerCase() === 'td');
    if (cells.length >= 2) {
      const k = cleanText(cells[0]).replace(/:$/, '').toLowerCase();
      const v = cleanText(cells[1]);
      kv.set(k, v);
    }
  }

  const ids = parseIdentifiers(kv.get('identifiers') ?? '');
  if (!ids.hostOrigin) {
    const rawOrigin = kv.get('origin');
    if (rawOrigin) ids.hostOrigin = extractOrigin(rawOrigin);
  }
  const sig = normalizeSignature(kv.get('signature'));
  const typeText = kv.get('type') ?? '';
  const parsedTypes = parseTypeSummary(typeText);
  const name = kv.get('name') ?? kv.get('name attribute') ?? '';
  const label = kv.get('label') ?? '';
  const placeholder = kv.get('placeholder') || undefined;
  const section = kv.get('section') || undefined;
  const acAttr = kv.get('autocomplete attribute') || undefined;

  const isVisibleRaw = (kv.get('is visible') ?? '').toLowerCase();
  const isFocusableRaw = (kv.get('is focusable') ?? '').toLowerCase();
  const isEmptyRaw = (kv.get('is empty') ?? '').toLowerCase();

  let key: string;
  if (ids.rendererId) {
    key = `rid:${ids.hostFrame ?? ''}:${ids.rendererId}`;
  } else if (sig) {
    key = `sig:${sig}:${fieldIndex}`;
  } else {
    key = `idx:${fieldIndex}:${name}`;
  }

  return {
    key,
    fieldIndex,
    rendererId: ids.rendererId,
    fieldSignature: sig,
    hostFrame: ids.hostFrame,
    hostOrigin: ids.hostOrigin,
    hostFormRendererId: ids.hostFormRendererId,
    name,
    label,
    placeholder,
    inputType: kv.get('form control type') || undefined,
    autocompleteAttr: acAttr,
    isVisible: isVisibleRaw ? isVisibleRaw.startsWith('yes') || isVisibleRaw === '1' : undefined,
    isFocusable: isFocusableRaw
      ? isFocusableRaw.startsWith('yes') || isFocusableRaw === '1'
      : undefined,
    isEmpty: isEmptyRaw ? isEmptyRaw.startsWith('yes') || isEmptyRaw === '1' : undefined,
    section,
    overallType: parsedTypes.overallType,
    htmlType: parsedTypes.htmlType,
    heuristicType: parsedTypes.heuristicType,
    serverType: parsedTypes.serverType,
    typeSummary: typeText || undefined,
    heuristicMatches: [],
    fillAttempts: [],
    jsModifications: [],
    sources: ['autofill-internals'],
    rawLogIds: [rawLogId],
  };
}

interface ParsedFormDiv {
  formSignature?: string;
  alternativeFormSignature?: string;
  structuralFormSignature?: string;
  formName?: string;
  formRendererId?: string;
  hostFrame?: string;
  origin: string;
  pageUrl?: string;
  actionUrl?: string;
  mayRunAutofillAi?: boolean;
  fields: FieldRecord[];
}

function parseFormDiv(formDiv: Element, rawLogId: string): ParsedFormDiv | null {
  const table =
    formDiv.tagName.toLowerCase() === 'table'
      ? formDiv
      : Array.from(formDiv.children).find((c) => c.tagName.toLowerCase() === 'table');
  if (!table) return null;

  let formSignature: string | undefined;
  let alternativeFormSignature: string | undefined;
  let structuralFormSignature: string | undefined;
  let formName: string | undefined;
  let formRendererId: string | undefined;
  let hostFrame: string | undefined;
  let origin = 'unknown';
  let pageUrl: string | undefined;
  let actionUrl: string | undefined;
  let mayRunAutofillAi: boolean | undefined;
  const fields: FieldRecord[] = [];

  for (const row of getDirectRows(table)) {
    const cells = Array.from(row.children).filter((c) => c.tagName.toLowerCase() === 'td');
    if (cells.length < 2) continue;
    const key = cleanText(cells[0]).replace(/:$/, '').trim();
    const keyLower = key.toLowerCase();
    const valCell = cells[1]!;

    const isFieldRow = keyLower === 'field' || /^field \d+$/.test(keyLower);
    if (isFieldRow) {
      let nestedTable: Element | null = valCell.querySelector('table');
      // FormSubmissionDetected wraps field tables in <table><table>...</table></table>.
      while (nestedTable && getDirectRows(nestedTable).length === 0) {
        const inner = Array.from(nestedTable.children).find(
          (c) => c.tagName.toLowerCase() === 'table',
        );
        if (!inner) break;
        nestedTable = inner;
      }
      if (nestedTable && getDirectRows(nestedTable).length > 0) {
        const idx = keyLower === 'field' ? fields.length : Number(keyLower.slice(6));
        fields.push(parseFieldTable(nestedTable, idx, rawLogId));
      }
      continue;
    }

    const val = cleanText(valCell);
    if (keyLower === 'form signature') {
      formSignature = normalizeSignature(val);
    } else if (keyLower === 'form alternative signature') {
      alternativeFormSignature = normalizeSignature(val);
    } else if (keyLower === 'form structural signature') {
      structuralFormSignature = normalizeSignature(val);
    } else if (keyLower === 'form name') {
      formName = val || undefined;
    } else if (keyLower === 'renderer id') {
      formRendererId = val || undefined;
    } else if (keyLower === 'host frame') {
      const ids = parseIdentifiers(`host frame: ${val}`);
      hostFrame = ids.hostFrame;
      if (ids.hostOrigin) origin = ids.hostOrigin;
    } else if (keyLower === 'identifiers') {
      const ids = parseIdentifiers(val);
      if (ids.rendererId !== undefined) formRendererId = ids.rendererId;
      if (ids.hostFrame) hostFrame = ids.hostFrame;
      if (ids.hostOrigin) origin = ids.hostOrigin;
    } else if (keyLower === 'target url' || keyLower === 'url') {
      if (val && val !== 'Invalid URL') {
        pageUrl = val;
        actionUrl = val;
        if (origin === 'unknown') origin = extractOrigin(val);
      }
    } else if (keyLower === 'action') {
      if (val && val !== 'Invalid URL') actionUrl = val;
    } else if (keyLower === 'may run autofillai model') {
      mayRunAutofillAi = val.toLowerCase() === 'yes';
    }
  }

  if (formRendererId === undefined) {
    formRendererId = fields.find((f) => f.hostFormRendererId !== undefined)?.hostFormRendererId;
  }
  if (!hostFrame) {
    hostFrame = fields.find((f) => f.hostFrame)?.hostFrame;
  }
  if (origin === 'unknown') {
    const fieldOrigin = fields.find((f) => f.hostOrigin && f.hostOrigin !== 'unknown')?.hostOrigin;
    if (fieldOrigin) origin = fieldOrigin;
  }

  return {
    formSignature,
    alternativeFormSignature,
    structuralFormSignature,
    formName,
    formRendererId,
    hostFrame,
    origin,
    pageUrl,
    actionUrl,
    mayRunAutofillAi,
    fields,
  };
}

function mergeField(existing: FieldRecord, incoming: FieldRecord): void {
  if (incoming.fieldIndex !== undefined) existing.fieldIndex = incoming.fieldIndex;
  if (incoming.rendererId) existing.rendererId = incoming.rendererId;
  if (incoming.fieldSignature) existing.fieldSignature = incoming.fieldSignature;
  if (incoming.hostFrame) existing.hostFrame = incoming.hostFrame;
  if (incoming.hostOrigin) existing.hostOrigin = incoming.hostOrigin;
  if (incoming.hostFormRendererId) existing.hostFormRendererId = incoming.hostFormRendererId;
  if (incoming.name && !existing.name) existing.name = incoming.name;
  if (incoming.label && !existing.label) existing.label = incoming.label;
  if (incoming.placeholder) existing.placeholder = incoming.placeholder;
  if (incoming.inputType) existing.inputType = incoming.inputType;
  if (incoming.autocompleteAttr !== undefined)
    existing.autocompleteAttr = incoming.autocompleteAttr;
  if (incoming.isVisible !== undefined) existing.isVisible = incoming.isVisible;
  if (incoming.isFocusable !== undefined) existing.isFocusable = incoming.isFocusable;
  if (incoming.isEmpty !== undefined) existing.isEmpty = incoming.isEmpty;
  if (incoming.section) existing.section = incoming.section;
  if (incoming.overallType) existing.overallType = incoming.overallType;
  if (incoming.htmlType) existing.htmlType = incoming.htmlType;
  if (incoming.heuristicType) existing.heuristicType = incoming.heuristicType;
  if (incoming.serverType) existing.serverType = incoming.serverType;
  if (incoming.typeSummary) existing.typeSummary = incoming.typeSummary;
  for (const id of incoming.rawLogIds) {
    if (!existing.rawLogIds.includes(id)) existing.rawLogIds.push(id);
  }
}

function findOrCreateForm(
  bucket: MarkerBucket,
  formMap: Map<string, FormTimeline>,
  parsed: ParsedFormDiv,
  rawLogId: string,
  sourceFile?: string,
): FormTimeline {
  const formIdPart = parsed.formSignature ?? `rid:${parsed.formRendererId ?? 'unknown'}`;
  const formKey = `${bucket.index}|${parsed.origin}|${formIdPart}|${parsed.formRendererId ?? ''}`;
  let form =
    formMap.get(formKey) ??
    (parsed.formRendererId !== undefined
      ? bucket.forms.find(
          (f) =>
            f.formRendererId === parsed.formRendererId &&
            (f.origin === parsed.origin || parsed.origin === 'unknown' || f.origin === 'unknown'),
        )
      : undefined) ??
    (parsed.fields.length > 0
      ? bucket.forms.find((f) =>
          parsed.fields.some(
            (pf) =>
              pf.rendererId &&
              f.fields.some(
                (ef) =>
                  ef.rendererId === pf.rendererId &&
                  (!pf.hostFrame || !ef.hostFrame || ef.hostFrame === pf.hostFrame),
              ),
          ),
        )
      : undefined);
  if (!form) {
    form = {
      id: `af-m${bucket.index}-f${bucket.forms.length + 1}`,
      markerIndex: bucket.index,
      markerLabel: bucket.label,
      origin: parsed.origin,
      sourceFile,
      pageUrl: parsed.pageUrl,
      actionUrl: parsed.actionUrl,
      formName: parsed.formName,
      formRendererId: parsed.formRendererId,
      isSyntheticUnowned: parsed.formRendererId === '0',
      formSignature: parsed.formSignature,
      alternativeFormSignature: parsed.alternativeFormSignature,
      structuralFormSignature: parsed.structuralFormSignature,
      frames: [],
      mayRunAutofillAi: parsed.mayRunAutofillAi,
      sources: ['autofill-internals'],
      abortReasons: [],
      fillEvents: [],
      rationalizationNotes: [],
      submissionEvents: [],
      fields: [],
      rawLogIds: [],
    };
    formMap.set(formKey, form);
    bucket.forms.push(form);
  }

  if (parsed.pageUrl && !form.pageUrl) form.pageUrl = parsed.pageUrl;
  if (parsed.actionUrl && !form.actionUrl) form.actionUrl = parsed.actionUrl;
  if (parsed.formName && !form.formName) form.formName = parsed.formName;
  if (parsed.mayRunAutofillAi !== undefined) form.mayRunAutofillAi = parsed.mayRunAutofillAi;
  if (parsed.hostFrame && !form.frames.includes(parsed.hostFrame)) {
    form.frames.push(parsed.hostFrame);
  }
  for (const f of parsed.fields) {
    if (f.hostOrigin && !form.frames.includes(f.hostOrigin)) {
      form.frames.push(f.hostOrigin);
    }
    const existing = form.fields.find(
      (x) =>
        (f.rendererId &&
          x.rendererId === f.rendererId &&
          (!f.hostFrame || !x.hostFrame || x.hostFrame === f.hostFrame)) ||
        (f.fieldSignature &&
          x.fieldSignature === f.fieldSignature &&
          x.fieldIndex === f.fieldIndex) ||
        (!f.rendererId &&
          !f.fieldSignature &&
          f.fieldIndex !== undefined &&
          x.fieldIndex === f.fieldIndex),
    );
    if (existing) {
      mergeField(existing, f);
    } else {
      form.fields.push(f);
    }
  }
  if (!form.rawLogIds.includes(rawLogId)) form.rawLogIds.push(rawLogId);
  return form;
}

function attachAbortEntries(
  bucket: MarkerBucket,
  formMap: Map<string, FormTimeline>,
  el: Element,
  abortMsg: string,
  detail: string,
  rawLogId: string,
  fallbackToLastForm: boolean,
  sourceFile?: string,
): void {
  const formEls = Array.from(el.querySelectorAll('.form'));
  let attachedAny = false;
  for (const formEl of formEls) {
    const parsed = parseFormDiv(formEl, rawLogId);
    if (!parsed) continue;
    const form = findOrCreateForm(bucket, formMap, parsed, rawLogId, sourceFile);
    if (!form.abortReasons.some((a) => a.message === abortMsg)) {
      form.abortReasons.push({ message: abortMsg, detail, rawLogId });
    }
    attachedAny = true;
  }
  if (!attachedAny && fallbackToLastForm) {
    const lastForm = bucket.forms.at(-1);
    if (lastForm) {
      if (!lastForm.abortReasons.some((a) => a.message === abortMsg)) {
        lastForm.abortReasons.push({ message: abortMsg, detail, rawLogId });
      }
      if (!lastForm.rawLogIds.includes(rawLogId)) lastForm.rawLogIds.push(rawLogId);
    }
  }
}

export function parseAutofillInternalsDocument(doc: Document, fileName?: string): SessionModel {
  const versionInfo = extractVersionInfo(doc);
  const rawLogs: Record<string, RawLogEntry> = {};
  const warnings: string[] = [];

  const markers: MarkerBucket[] = [];
  let currentMarker: MarkerBucket = { index: 0, label: 'Before first marker', forms: [] };
  markers.push(currentMarker);

  const formMap = new Map<string, FormTimeline>();
  const pendingRegexMatches: {
    markerIndex: number;
    rendererId: string;
    hostFrame?: string;
    match: HeuristicMatch;
  }[] = [];

  const container = doc.querySelector('#log-entries') ?? doc.body;
  const children = container ? Array.from(container.children) : [];
  let logSeq = 0;

  for (const el of children) {
    const classList = el.getAttribute('class') ?? '';
    if (classList.split(/\s+/).includes('marker')) {
      const label = cleanText(el) || `Marker #${markers.length}`;
      currentMarker = { index: markers.length, label, forms: [] };
      markers.push(currentMarker);
      continue;
    }

    if (!classList.split(/\s+/).includes('log-entry')) continue;

    const scope = el.getAttribute('scope') ?? 'Unknown';
    const msgEl = el.querySelector('.log-message');
    const message = msgEl?.getAttribute('message') ?? undefined;
    const rawLogId = `af-${++logSeq}`;
    const text = cleanText(el);

    rawLogs[rawLogId] = {
      id: rawLogId,
      source: 'autofill-internals',
      markerIndex: currentMarker.index,
      scope,
      message,
      text,
      html: el.outerHTML,
    };

    // 1. ParsedForms & ProcessingServerData
    if (message === 'ParsedForms' || message === 'ProcessingServerData' || scope === 'Parsing') {
      if (message === 'LocalHeuristicRegExMatched') {
        const kv = new Map<string, string>();
        const tbl = el.querySelector('table');
        if (tbl) {
          for (const row of getDirectRows(tbl)) {
            const cells = Array.from(row.children).filter((c) => c.tagName.toLowerCase() === 'td');
            if (cells.length >= 2) {
              kv.set(cleanText(cells[0]).replace(/:$/, '').toLowerCase(), cleanText(cells[1]));
            }
          }
        }
        const ids = parseIdentifiers(kv.get('field identifiers') ?? '');
        if (ids.rendererId) {
          pendingRegexMatches.push({
            markerIndex: currentMarker.index,
            rendererId: ids.rendererId,
            hostFrame: ids.hostFrame,
            match: {
              matchIn: kv.get('match in') ?? '',
              regex: kv.get('regex') ?? '',
              value: kv.get('value') ?? '',
              matchedSubstring: kv.get('matched substring') ?? '',
              rawLogId,
            },
          });
        }
        continue;
      }

      if (message === 'LocalHeuristicDidNotFindEnoughFillableFields') {
        const firstLine = text.split('\n')[0] ?? message;
        attachAbortEntries(
          currentMarker,
          formMap,
          el,
          message,
          firstLine,
          rawLogId,
          true,
          fileName,
        );
        continue;
      }

      const formDivs = Array.from(el.querySelectorAll('.form'));
      for (const formDiv of formDivs) {
        const parsed = parseFormDiv(formDiv, rawLogId);
        if (parsed) {
          findOrCreateForm(currentMarker, formMap, parsed, rawLogId, fileName);
        }
      }
      continue;
    }

    // 2. AbortParsing
    if (scope === 'AbortParsing') {
      const firstLine = text.split('\n')[0] ?? message ?? 'AbortParsing';
      attachAbortEntries(
        currentMarker,
        formMap,
        el,
        message ?? 'AbortParsing',
        firstLine,
        rawLogId,
        false,
        fileName,
      );
      continue;
    }

    // 3. Filling (SendFillingData)
    if (scope === 'Filling') {
      const fillingProduct = text.match(/filling product:\s*([^\n]+)/i)?.[1]?.trim();
      const isRefill = /is refill:\s*1/i.test(text);
      const formDiv = el.querySelector('.form');
      if (formDiv) {
        const parsed = parseFormDiv(formDiv, rawLogId);
        if (parsed) {
          const form = findOrCreateForm(currentMarker, formMap, parsed, rawLogId, fileName);
          form.fillEvents.push({ fillingProduct, isRefill, rawLogId });

          // The sibling <table> directly after `.form` holds per-field Fillable / Skipped rows.
          const containerEl = msgEl ?? el;
          const statusTable = Array.from(containerEl.children).find(
            (c) => c.tagName.toLowerCase() === 'table',
          );
          if (statusTable) {
            for (const row of getDirectRows(statusTable)) {
              const cells = Array.from(row.children).filter(
                (c) => c.tagName.toLowerCase() === 'td',
              );
              const rowText = cells.map((c) => cleanText(c)).filter(Boolean);
              if (rowText.length === 0) continue;

              const idxMatch = rowText[0]?.match(/^Field\s+(\d+)/i);
              if (!idxMatch?.[1]) continue;
              const fieldIdx = Number(idxMatch[1]);
              const targetField =
                form.fields.find((f) => f.fieldIndex === fieldIdx) ?? form.fields[fieldIdx];
              if (!targetField) continue;

              const fullRow = rowText.join(' | ');
              let attempt: FieldFillAttempt;
              if (cells.length === 1 && /Fillable/i.test(fullRow)) {
                const filled =
                  /has value:\s*[01]->1/i.test(fullRow) || /autofilled:\s*[01]->1/i.test(fullRow);
                attempt = {
                  fillingProduct,
                  isRefill,
                  status: filled ? 'filled' : 'failed',
                  detail: fullRow,
                  rawLogId,
                };
              } else {
                const skippedCell = rowText.find((t) => /^Skipped:/i.test(t));
                const extraDetail = rowText
                  .slice(1)
                  .filter((t) => t !== skippedCell)
                  .join(' ')
                  .trim();
                let status: FieldFillAttempt['status'];
                if (skippedCell) {
                  status = 'skipped';
                } else if (/Fillable/i.test(fullRow)) {
                  status = 'filled';
                } else {
                  status = 'failed';
                }
                attempt = {
                  fillingProduct,
                  isRefill,
                  status,
                  skipReason: skippedCell?.replace(/^Skipped:\s*/i, '').trim(),
                  detail: extraDetail || fullRow,
                  rawLogId,
                };
              }
              targetField.fillAttempts.push(attempt);
              if (!targetField.rawLogIds.includes(rawLogId)) {
                targetField.rawLogIds.push(rawLogId);
              }
            }
          }
        }
      }
      continue;
    }

    // 4. WebsiteModifiedFieldValue (JavaScriptChangedAutofilledValue)
    if (scope === 'WebsiteModifiedFieldValue') {
      const formDiv = el.querySelector('.form');
      const innerTable = formDiv?.querySelector('table');
      if (formDiv && innerTable) {
        const kv = new Map<string, string>();
        for (const row of getDirectRows(innerTable)) {
          const cells = Array.from(row.children).filter((c) => c.tagName.toLowerCase() === 'td');
          if (cells.length >= 2) {
            kv.set(cleanText(cells[0]).replace(/:$/, '').toLowerCase(), cleanText(cells[1]));
          }
        }
        const ids = parseIdentifiers(kv.get('identifiers') ?? '');
        const divText = cleanText(formDiv);
        const oldStruct = divText.match(/Old value structure:\s*'([^']*)'/i)?.[1] ?? '';
        const newStruct = divText.match(/New value structure:\s*'([^']*)'/i)?.[1] ?? '';

        // Attach to matching field in current marker
        let attached = false;
        for (const form of currentMarker.forms) {
          const field = form.fields.find(
            (f) =>
              (ids.rendererId &&
                f.rendererId === ids.rendererId &&
                (!ids.hostFrame || f.hostFrame === ids.hostFrame)) ||
              (kv.get('name') &&
                f.name === kv.get('name') &&
                form.formRendererId === ids.hostFormRendererId),
          );
          if (field) {
            field.jsModifications.push({
              oldStructure: oldStruct,
              newStructure: newStruct,
              rawLogId,
            });
            const acAttr = kv.get('autocomplete attribute');
            if (acAttr !== undefined && !field.autocompleteAttr) {
              field.autocompleteAttr = acAttr;
            }
            if (kv.get('form control type') && !field.inputType) {
              field.inputType = kv.get('form control type');
            }
            if (!field.rawLogIds.includes(rawLogId)) field.rawLogIds.push(rawLogId);
            if (!form.rawLogIds.includes(rawLogId)) form.rawLogIds.push(rawLogId);
            attached = true;
            break;
          }
        }
        if (!attached) {
          warnings.push(`Could not match JS modification log ${rawLogId} to a parsed field.`);
        }
      }
      continue;
    }

    // 5. Rationalization
    if (scope === 'Rationalization') {
      const lastForm = currentMarker.forms.at(-1);
      if (lastForm) {
        lastForm.rationalizationNotes.push({ text, rawLogId });
        lastForm.rawLogIds.push(rawLogId);
      }
      continue;
    }

    // 6. Submission, Profile Import, Card Upload & Suggestion Suppressed
    if (
      scope === 'Submission' ||
      scope === 'AddressProfileFormImport' ||
      scope === 'CreditCardUploadStatus' ||
      scope === 'CardUploadDecision' ||
      message === 'SuggestionSuppressed'
    ) {
      const formDiv = el.querySelector('.form');
      let targetForm: FormTimeline | undefined;
      if (formDiv) {
        const parsed = parseFormDiv(formDiv, rawLogId);
        if (parsed) {
          targetForm = findOrCreateForm(currentMarker, formMap, parsed, rawLogId, fileName);
        }
      }
      targetForm ??= currentMarker.forms.at(-1);
      if (targetForm) {
        let kind: FormTimeline['submissionEvents'][number]['kind'] = 'submitted';
        if (message === 'ImportAddressProfileFromFormFailed') kind = 'import-failed';
        else if (message === 'ImportAddressProfileFromForm') kind = 'import-ok';
        else if (message === 'CreditCardUploadDisabled') kind = 'card-upload-disabled';
        else if (message === 'CardUploadDecisionUploadNotOffered') kind = 'card-upload-not-offered';
        else if (message === 'CardUploadDecisionUploadOffered') kind = 'card-upload-offered';
        else if (message === 'SuggestionSuppressed') kind = 'suggestion-suppressed';
        targetForm.submissionEvents.push({
          kind,
          detail: text.split('\n').slice(0, 3).join(' '),
          rawLogId,
        });
        if (!targetForm.rawLogIds.includes(rawLogId)) targetForm.rawLogIds.push(rawLogId);
      }
    }
  }

  // Attach LocalHeuristicRegExMatched entries to their fields
  for (const pm of pendingRegexMatches) {
    const bucket = markers[pm.markerIndex];
    if (!bucket) continue;
    for (const form of bucket.forms) {
      const field = form.fields.find(
        (f) => f.rendererId === pm.rendererId && (!pm.hostFrame || f.hostFrame === pm.hostFrame),
      );
      if (field) {
        const dup = field.heuristicMatches.some(
          (m) =>
            m.regex === pm.match.regex &&
            m.matchIn === pm.match.matchIn &&
            m.matchedSubstring === pm.match.matchedSubstring,
        );
        if (!dup) {
          field.heuristicMatches.push(pm.match);
        }
        break;
      }
    }
  }

  // Drop empty "Before first marker" bucket if markers were added and nothing happened before #1
  const nonEmptyMarkers = markers.filter((m, idx) => idx > 0 || m.forms.length > 0);
  const finalMarkers = nonEmptyMarkers.length > 0 ? nonEmptyMarkers : markers;

  return {
    metadata: {
      sources: ['autofill-internals'],
      ...versionInfo,
      fileNames: fileName ? [fileName] : [],
    },
    markers: finalMarkers,
    rawLogs,
    warnings,
  };
}
