import { cleanText, extractOrigin } from './dom.js';
import type {
  DevToolsFormIssue,
  DomFieldSnapshot,
  DomFormSnapshot,
  DomLabelSnapshot,
  DomSnapshotDocument,
  FieldRecord,
  FormTimeline,
  RawLogEntry,
  SessionModel,
} from './types.js';

const NON_FIELD_INPUT_TYPES = new Set(['submit', 'button', 'reset', 'image']);
const LABELABLE_TAGS = new Set([
  'button',
  'input',
  'meter',
  'output',
  'progress',
  'select',
  'textarea',
]);
const INTERACTIVE_GROUP_SELECTOR =
  'button, [role="radio"], [role="radiogroup"], [role="listbox"], [role="switch"], [role="checkbox"], [role="tablist"], [role="option"]';

function normalizeControlType(el: Element): {
  tag: 'input' | 'select' | 'textarea';
  inputType: string;
} {
  const tag = el.tagName.toLowerCase();
  if (tag === 'select') {
    return {
      tag: 'select',
      inputType: el.hasAttribute('multiple') ? 'select-multiple' : 'select-one',
    };
  }
  if (tag === 'textarea') {
    return { tag: 'textarea', inputType: 'textarea' };
  }
  const rawType = (el.getAttribute('type') ?? 'text').trim().toLowerCase() || 'text';
  return { tag: 'input', inputType: rawType };
}

function isLabelableElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    return (el.getAttribute('type') ?? 'text').trim().toLowerCase() !== 'hidden';
  }
  return LABELABLE_TAGS.has(tag) || tag.includes('-');
}

function isFormFieldControl(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'select' || tag === 'textarea') return true;
  if (tag !== 'input') return false;
  const rawType = (el.getAttribute('type') ?? 'text').trim().toLowerCase() || 'text';
  return !NON_FIELD_INPUT_TYPES.has(rawType);
}

function snippetForElement(el: Element): string {
  const html = (el.outerHTML ?? '').replace(/\s+/g, ' ').trim();
  return html.length > 220 ? `${html.slice(0, 217)}...` : html;
}

function findElementByIdSafe(doc: Document, id: string): Element | null {
  if (!id) return null;
  if (typeof doc.getElementById === 'function') {
    const found = doc.getElementById(id);
    if (found) return found;
  }
  for (const el of Array.from(doc.querySelectorAll('[id]'))) {
    if (el.getAttribute('id') === id) return el;
  }
  return null;
}

function findElementByNameSafe(doc: Document, name: string): Element | null {
  if (!name) return null;
  for (const el of Array.from(doc.querySelectorAll('[name]'))) {
    if (el.getAttribute('name') === name) return el;
  }
  return null;
}

function computeVisibility(el: Element, inputType: string): boolean {
  if (inputType === 'hidden') return false;
  if (el.hasAttribute('hidden') || el.closest('[hidden]')) return false;
  if (typeof el.getBoundingClientRect === 'function') {
    const rect =
      typeof el.getBoundingClientRect === 'function'
        ? el.getBoundingClientRect()
        : { width: 1, height: 1 };
    // In headless/browser contexts, rendered visible controls have non-zero geometry.
    // Some JSDOM/linkedom implementations stub getBoundingClientRect() to all zeros; treat only
    // browser windows with innerWidth > 0 as layout-capable.
    const view = el.ownerDocument?.defaultView as { innerWidth?: number } | null | undefined;
    if (view && typeof view.innerWidth === 'number' && view.innerWidth > 0) {
      return rect.width > 0 && rect.height > 0;
    }
  }
  return true;
}

function findOwnerForm(el: Element, doc: Document): Element | null {
  const formAttr = el.getAttribute('form')?.trim();
  if (formAttr) {
    const target = findElementByIdSafe(doc, formAttr);
    if (target && target.tagName.toLowerCase() === 'form') return target;
  }
  return el.closest('form');
}

function findNearbyUnlinkedControl(
  labelEl: Element,
  formEl: Element | null,
  doc: Document,
): Element | null {
  const isCandidate = (el: Element): boolean =>
    isFormFieldControl(el) &&
    normalizeControlType(el).inputType !== 'hidden' &&
    findOwnerForm(el, doc) === formEl;

  // 1. Direct next sibling or single control inside the next sibling wrapper
  const sib = labelEl.nextElementSibling;
  if (sib) {
    if (isCandidate(sib)) return sib;
    const nested = Array.from(sib.querySelectorAll('input, select, textarea')).filter(isCandidate);
    if (nested.length === 1) return nested[0]!;
  }

  // 2. Same parent wrapper holding this label and a single control (common React/Tailwind pattern)
  const parent = labelEl.parentElement;
  if (
    parent &&
    parent.tagName.toLowerCase() !== 'form' &&
    parent.tagName.toLowerCase() !== 'body'
  ) {
    const labelsInParent = Array.from(parent.querySelectorAll('label'));
    const controlsInParent = Array.from(parent.querySelectorAll('input, select, textarea')).filter(
      isCandidate,
    );
    if (labelsInParent.length === 1 && controlsInParent.length === 1) {
      return controlsInParent[0]!;
    }
  }
  return null;
}

function detectsGroupHeading(labelEl: Element): boolean {
  const sib = labelEl.nextElementSibling;
  if (sib) {
    if (sib.matches(INTERACTIVE_GROUP_SELECTOR) || sib.querySelector(INTERACTIVE_GROUP_SELECTOR)) {
      const hasRealField = Boolean(
        sib.matches('input:not([type="hidden"]), select, textarea') ||
        sib.querySelector('input:not([type="hidden"]), select, textarea'),
      );
      if (!hasRealField) return true;
    }
  }
  const parent = labelEl.parentElement;
  if (
    parent &&
    parent.tagName.toLowerCase() !== 'form' &&
    parent.tagName.toLowerCase() !== 'body'
  ) {
    const hasRealField = Boolean(
      parent.querySelector('input:not([type="hidden"]), select, textarea'),
    );
    const interactiveCount = parent.querySelectorAll(INTERACTIVE_GROUP_SELECTOR).length;
    if (!hasRealField && interactiveCount >= 1) return true;
  }
  return false;
}

const SIMPLE_CSS_IDENT = /^[A-Za-z_-][A-Za-z0-9_-]*$/;

function escapeCssAttr(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatTagIdSelector(tag: string, id: string): string {
  return SIMPLE_CSS_IDENT.test(id) ? `${tag}#${id}` : `${tag}[id="${escapeCssAttr(id)}"]`;
}

function siblingOfTypeSegment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) return tag;
  const sameTagSiblings = Array.from(parent.children).filter(
    (c) => c.tagName.toLowerCase() === tag,
  );
  if (sameTagSiblings.length <= 1) return tag;
  return `${tag}:nth-of-type(${sameTagSiblings.indexOf(el) + 1})`;
}

function formSelectorPrefix(
  formEl: Element | null,
  totalForms: number,
  idCounts: Map<string, number>,
): string {
  if (!formEl) return '';
  const fId = formEl.getAttribute('id')?.trim();
  if (fId && idCounts.get(fId) === 1) return formatTagIdSelector('form', fId);
  const fName = formEl.getAttribute('name')?.trim();
  if (fName) return `form[name="${escapeCssAttr(fName)}"]`;
  if (totalForms <= 1) return 'form';
  return siblingOfTypeSegment(formEl);
}

function buildElementPath(el: Element, stopAt: Element | null): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== stopAt && cur.tagName.toLowerCase() !== 'body' && parts.length < 6) {
    parts.unshift(siblingOfTypeSegment(cur));
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

function buildCssSelector(
  el: Element,
  ownerForm: Element | null,
  doc: Document,
  totalForms: number,
  idCounts: Map<string, number>,
): string {
  const tag = el.tagName.toLowerCase();
  const prefix = formSelectorPrefix(ownerForm, totalForms, idCounts);
  const idAttr = el.getAttribute('id')?.trim() ?? '';
  if (idAttr && idCounts.get(idAttr) === 1) {
    const idSel = formatTagIdSelector(tag, idAttr);
    return prefix ? `${prefix} ${idSel}` : idSel;
  }

  const scope: ParentNode = ownerForm ?? doc;
  const nameAttr = el.getAttribute('name')?.trim() ?? '';
  if (nameAttr) {
    const sameNameCount = Array.from(scope.querySelectorAll(tag)).filter(
      (n) => (n.getAttribute('name')?.trim() ?? '') === nameAttr,
    ).length;
    if (sameNameCount === 1) {
      const nameSel = `${tag}[name="${escapeCssAttr(nameAttr)}"]`;
      return prefix ? `${prefix} ${nameSel}` : nameSel;
    }
  }

  if (tag === 'label') {
    const htmlFor = el.getAttribute('for')?.trim() ?? '';
    if (htmlFor) {
      const sameForCount = Array.from(scope.querySelectorAll('label')).filter(
        (n) => (n.getAttribute('for')?.trim() ?? '') === htmlFor,
      ).length;
      if (sameForCount === 1) {
        const forSel = `label[for="${escapeCssAttr(htmlFor)}"]`;
        return prefix ? `${prefix} ${forSel}` : forSel;
      }
    }
  }

  const relPath = buildElementPath(el, ownerForm);
  return prefix ? `${prefix} > ${relPath}` : relPath;
}

function countNewlines(str: string, from: number, to: number): number {
  let count = 0;
  for (let i = from; i < to; i += 1) {
    if (str.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

function findTagClose(html: string, start: number): number {
  let quote = '';
  for (let i = start; i < html.length; i += 1) {
    const ch = html.charAt(i);
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function recordOpeningTagLine(
  tagName: string,
  tagBody: string,
  line: number,
  controlEntries: { tag: string; line: number }[],
  labelEntries: number[],
): void {
  if (tagName === 'label') {
    labelEntries.push(line);
  } else if (tagName === 'select' || tagName === 'textarea') {
    controlEntries.push({ tag: tagName, line });
  } else if (tagName === 'input') {
    const typeMatch = tagBody.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/i);
    const inputType = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? 'text')
      .trim()
      .toLowerCase();
    if (!NON_FIELD_INPUT_TYPES.has(inputType || 'text')) {
      controlEntries.push({ tag: 'input', line });
    }
  }
}

function extractStaticHtmlLineMaps(
  rawHtml: string,
  controls: Element[],
  labels: Element[],
): { controlLines: Map<Element, number>; labelLines: Map<Element, number> } {
  const controlEntries: { tag: string; line: number }[] = [];
  const labelEntries: number[] = [];

  let line = 1;
  let pos = 0;
  while (pos < rawHtml.length) {
    const lt = rawHtml.indexOf('<', pos);
    if (lt === -1) break;
    line += countNewlines(rawHtml, pos, lt);

    if (rawHtml.startsWith('<!--', lt)) {
      const endComment = rawHtml.indexOf('-->', lt + 4);
      const nextPos = endComment === -1 ? rawHtml.length : endComment + 3;
      line += countNewlines(rawHtml, lt, nextPos);
      pos = nextPos;
      continue;
    }

    const gt = findTagClose(rawHtml, lt + 1);
    if (gt === -1) break;
    const tagBody = rawHtml.slice(lt + 1, gt);
    const tagMatch = tagBody.match(/^([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/);
    const tagName = tagMatch?.[1]?.toLowerCase() ?? '';

    if (tagName === 'script' || tagName === 'style') {
      const closeRe = tagName === 'script' ? /<\/script\s*>/i : /<\/style\s*>/i;
      const tail = rawHtml.slice(gt + 1);
      const closeMatch = closeRe.exec(tail);
      const nextPos = closeMatch
        ? gt + 1 + closeMatch.index + closeMatch[0].length
        : rawHtml.length;
      line += countNewlines(rawHtml, lt, nextPos);
      pos = nextPos;
      continue;
    }

    recordOpeningTagLine(tagName, tagBody, line, controlEntries, labelEntries);
    line += countNewlines(rawHtml, lt, gt + 1);
    pos = gt + 1;
  }

  const controlLines = new Map<Element, number>();
  if (
    controlEntries.length === controls.length &&
    controlEntries.every((entry, idx) => controls.at(idx)?.tagName.toLowerCase() === entry.tag)
  ) {
    controls.forEach((el, idx) => {
      const entry = controlEntries.at(idx);
      if (entry) controlLines.set(el, entry.line);
    });
  }

  const labelLines = new Map<Element, number>();
  if (labelEntries.length === labels.length) {
    labels.forEach((el, idx) => {
      const ln = labelEntries.at(idx);
      if (ln !== undefined) labelLines.set(el, ln);
    });
  }

  return { controlLines, labelLines };
}

export interface CollectDomSnapshotOptions {
  url?: string;
  markerIndex?: number;
  markerLabel?: string;
  devtoolsIssues?: DevToolsFormIssue[];
  rawHtml?: string;
}

/**
 * Inspect any live browser Document or parsed HTML Document (via linkedom) and emit a
 * portable `DomSnapshotDocument` that captures label linkage, raw id/name attributes,
 * duplicate IDs, ARIA label targets, and optional DevTools `FormIssues`.
 */
export function collectDomSnapshotFromDocument(
  doc: Document,
  options: CollectDomSnapshotOptions = {},
): DomSnapshotDocument {
  const url = options.url ?? doc.URL ?? 'about:blank';
  const origin = extractOrigin(url);

  const idCounts = new Map<string, number>();
  for (const el of Array.from(doc.querySelectorAll('[id]'))) {
    const idVal = el.getAttribute('id') ?? '';
    if (idVal) idCounts.set(idVal, (idCounts.get(idVal) ?? 0) + 1);
  }

  const formElements = Array.from(doc.querySelectorAll('form'));
  const formIndexByEl = new Map<Element, number>();
  formElements.forEach((f, idx) => formIndexByEl.set(f, idx));

  const controlElements = Array.from(doc.querySelectorAll('input, select, textarea')).filter(
    isFormFieldControl,
  );
  const labelElements = Array.from(doc.querySelectorAll('label'));
  const { controlLines, labelLines } = options.rawHtml
    ? extractStaticHtmlLineMaps(options.rawHtml, controlElements, labelElements)
    : { controlLines: new Map<Element, number>(), labelLines: new Map<Element, number>() };

  // Map each form (or null for unowned) to its ordered controls
  const controlsByForm = new Map<number | null, Element[]>();
  for (const el of controlElements) {
    const owner = findOwnerForm(el, doc);
    const fIdx = owner ? (formIndexByEl.get(owner) ?? null) : null;
    const list = controlsByForm.get(fIdx) ?? [];
    list.push(el);
    controlsByForm.set(fIdx, list);
  }

  // Build control -> linked labels map & nearby label map
  const linkedLabelsByControl = new Map<Element, string[]>();
  const nearbyLabelByControl = new Map<Element, string>();
  const labelsByForm = new Map<number | null, DomLabelSnapshot[]>();

  for (const labelEl of labelElements) {
    const text = cleanText(labelEl);
    const htmlFor = labelEl.getAttribute('for');
    const ownerForm = labelEl.closest('form');
    const formDomIndex = ownerForm ? (formIndexByEl.get(ownerForm) ?? null) : null;

    let hasNestedControl = false;
    let targetExists: boolean | undefined;
    let targetIsLabelable: boolean | undefined;
    let matchesNameInsteadOfId: boolean | undefined;
    let looksLikeGroupHeading: boolean | undefined;
    let nearbyFieldIndex: number | undefined;

    if (htmlFor !== null) {
      const trimmedFor = htmlFor.trim();
      if (trimmedFor) {
        const target = findElementByIdSafe(doc, trimmedFor);
        targetExists = Boolean(target);
        if (target) {
          targetIsLabelable = isLabelableElement(target);
          if (isFormFieldControl(target)) {
            const list = linkedLabelsByControl.get(target) ?? [];
            if (text) list.push(text);
            linkedLabelsByControl.set(target, list);
          }
        } else {
          matchesNameInsteadOfId = Boolean(findElementByNameSafe(doc, trimmedFor));
        }
      }
    } else {
      const nested = Array.from(
        labelEl.querySelectorAll('input, select, textarea, button, meter, output, progress'),
      ).find(isLabelableElement);
      hasNestedControl = Boolean(nested);
      if (nested && isFormFieldControl(nested)) {
        const list = linkedLabelsByControl.get(nested) ?? [];
        if (text) list.push(text);
        linkedLabelsByControl.set(nested, list);
      } else if (!hasNestedControl) {
        const nearby = findNearbyUnlinkedControl(labelEl, ownerForm, doc);
        if (nearby) {
          const nearbyOwner = findOwnerForm(nearby, doc);
          const nearbyFormIdx = nearbyOwner ? (formIndexByEl.get(nearbyOwner) ?? null) : null;
          const siblingControls = controlsByForm.get(nearbyFormIdx) ?? [];
          const idx = siblingControls.indexOf(nearby);
          if (idx >= 0) {
            nearbyFieldIndex = idx;
            if (text && !nearbyLabelByControl.has(nearby)) {
              nearbyLabelByControl.set(nearby, text);
            }
          }
        } else if (detectsGroupHeading(labelEl)) {
          looksLikeGroupHeading = true;
        }
      }
    }

    const labelRecord: DomLabelSnapshot = {
      text,
      htmlFor,
      hasNestedControl,
      targetExists,
      targetIsLabelable,
      matchesNameInsteadOfId,
      looksLikeGroupHeading,
      nearbyFieldIndex,
      formDomIndex,
      selector: buildCssSelector(labelEl, ownerForm, doc, formElements.length, idCounts),
      line: labelLines.get(labelEl),
      outerHtmlSnippet: snippetForElement(labelEl),
    };
    const bucket = labelsByForm.get(formDomIndex) ?? [];
    bucket.push(labelRecord);
    labelsByForm.set(formDomIndex, bucket);
  }

  const buildFields = (els: Element[]): DomFieldSnapshot[] =>
    els.map((el, fieldIndex) => {
      const { tag, inputType } = normalizeControlType(el);
      const idRaw = el.getAttribute('id');
      const nameRaw = el.getAttribute('name');
      const idAttr = (idRaw ?? '').trim();
      const nameAttr = (nameRaw ?? '').trim();
      const acRaw = el.getAttribute('autocomplete');
      const ariaLabelledBy = el.getAttribute('aria-labelledby')?.trim() || undefined;
      const brokenAriaLabelledByIds: string[] = [];
      if (ariaLabelledBy) {
        for (const refId of ariaLabelledBy.split(/\s+/).filter(Boolean)) {
          if (!findElementByIdSafe(doc, refId)) {
            brokenAriaLabelledByIds.push(refId);
          }
        }
      }
      const maxLenRaw = el.getAttribute('maxlength');
      const parsedMaxLen = maxLenRaw ? Number.parseInt(maxLenRaw, 10) : NaN;

      return {
        fieldIndex,
        tag,
        inputType,
        idAttr,
        nameAttr,
        hasIdAttr: Boolean(idAttr),
        hasNameAttr: Boolean(nameAttr),
        autocompleteAttr: acRaw,
        placeholder: el.getAttribute('placeholder')?.trim() || undefined,
        ariaLabel: el.getAttribute('aria-label')?.trim() || undefined,
        ariaLabelledBy,
        brokenAriaLabelledByIds:
          brokenAriaLabelledByIds.length > 0 ? brokenAriaLabelledByIds : undefined,
        linkedLabelTexts: linkedLabelsByControl.get(el) ?? [],
        nearbyLabelText: nearbyLabelByControl.get(el),
        duplicateIdCount: idAttr ? (idCounts.get(idAttr) ?? 1) : undefined,
        isVisible: computeVisibility(el, inputType),
        disabled: el.hasAttribute('disabled') || undefined,
        readOnly: el.hasAttribute('readonly') || undefined,
        required: el.hasAttribute('required') || undefined,
        inputMode: el.getAttribute('inputmode')?.trim() || undefined,
        maxLength: Number.isNaN(parsedMaxLen) ? undefined : parsedMaxLen,
        selector: buildCssSelector(el, findOwnerForm(el, doc), doc, formElements.length, idCounts),
        line: controlLines.get(el),
        outerHtmlSnippet: snippetForElement(el),
      };
    });

  const forms: DomFormSnapshot[] = formElements.map((formEl, domIndex) => {
    const submitButtons = Array.from(formEl.querySelectorAll('button, input[type="submit"]')).map(
      (b) => ({
        text: cleanText(b) || b.getAttribute('value')?.trim() || '',
        type:
          b.getAttribute('type')?.trim().toLowerCase() ||
          (b.tagName.toLowerCase() === 'button' ? 'submit' : ''),
      }),
    );

    return {
      domIndex,
      idAttr: formEl.getAttribute('id')?.trim() || undefined,
      nameAttr: formEl.getAttribute('name')?.trim() || undefined,
      actionUrl: formEl.getAttribute('action')?.trim() || undefined,
      method: formEl.getAttribute('method')?.trim().toLowerCase() || undefined,
      autocompleteAttr: formEl.getAttribute('autocomplete'),
      fields: buildFields(controlsByForm.get(domIndex) ?? []),
      labels: labelsByForm.get(domIndex) ?? [],
      submitButtons: submitButtons.length > 0 ? submitButtons : undefined,
    };
  });

  const unownedControls = controlsByForm.get(null) ?? [];
  const unownedLabels = labelsByForm.get(null) ?? [];
  if (unownedControls.length > 0) {
    forms.push({
      domIndex: null,
      fields: buildFields(unownedControls),
      labels: unownedLabels,
    });
  }

  return {
    format: 'good-form-dom-snapshot',
    version: 1,
    url,
    origin,
    title: doc.title?.trim() || undefined,
    capturedAt: new Date().toISOString(),
    markerIndex: options.markerIndex,
    markerLabel: options.markerLabel,
    forms,
    unownedLabels:
      unownedControls.length === 0 && unownedLabels.length > 0 ? unownedLabels : undefined,
    devtoolsIssues:
      options.devtoolsIssues && options.devtoolsIssues.length > 0
        ? options.devtoolsIssues
        : undefined,
  };
}

export function tryParseDomSnapshotJson(raw: string): DomSnapshotDocument | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<DomSnapshotDocument>;
    if (
      parsed &&
      parsed.format === 'good-form-dom-snapshot' &&
      parsed.version === 1 &&
      Array.isArray(parsed.forms)
    ) {
      return parsed as DomSnapshotDocument;
    }
  } catch {
    return null;
  }
  return null;
}

export function isDomSnapshotJson(raw: string): boolean {
  return tryParseDomSnapshotJson(raw) !== null;
}

function matchIssueToForm(
  issue: DevToolsFormIssue,
  forms: FormTimeline[],
): FormTimeline | undefined {
  for (const form of forms) {
    if (issue.fieldId) {
      if (form.fields.some((f) => f.domId === issue.fieldId || f.name === issue.fieldId)) {
        return form;
      }
    }
    if (issue.fieldName) {
      if (form.fields.some((f) => f.domName === issue.fieldName || f.name === issue.fieldName)) {
        return form;
      }
    }
    if (issue.labelText) {
      const needle = issue.labelText.trim().toLowerCase();
      if (
        form.domLabels?.some((l) => l.text.toLowerCase() === needle) ||
        form.fields.some((f) => f.label.toLowerCase() === needle)
      ) {
        return form;
      }
    }
  }
  return forms.find((f) => !f.isSyntheticUnowned) ?? forms[0];
}

export function parseDomSnapshot(snapshot: DomSnapshotDocument, fileName?: string): SessionModel {
  const markerIndex = snapshot.markerIndex ?? 0;
  const markerLabel =
    snapshot.markerLabel ?? (markerIndex === 0 ? 'Initial capture' : `#${markerIndex} DOM capture`);
  const origin = snapshot.origin || extractOrigin(snapshot.url);
  const rawLogs: Record<string, RawLogEntry> = {};
  let rawSeq = 0;

  const addRaw = (scope: string, message: string, text: string): string => {
    const id = `dom-${++rawSeq}`;
    rawLogs[id] = {
      id,
      source: 'dom-snapshot',
      markerIndex,
      scope,
      message,
      text,
    };
    return id;
  };

  const forms: FormTimeline[] = [];

  for (const domForm of snapshot.forms) {
    const isSyntheticUnowned = domForm.domIndex === null;
    const formRawId = addRaw(
      'DOM',
      isSyntheticUnowned ? 'UnownedDomControls' : 'DomForm',
      JSON.stringify(
        {
          url: snapshot.url,
          formIndex: domForm.domIndex,
          id: domForm.idAttr,
          name: domForm.nameAttr,
          autocomplete: domForm.autocompleteAttr,
          fieldCount: domForm.fields.length,
          labelCount: domForm.labels.length,
        },
        null,
        2,
      ),
    );

    const formId = `m${markerIndex}-dom-${isSyntheticUnowned ? 'unowned' : domForm.domIndex}`;
    const fields: FieldRecord[] = domForm.fields.map((df) => {
      const fieldRawId = addRaw(
        'DOM',
        'DomField',
        df.outerHtmlSnippet ||
          JSON.stringify({
            tag: df.tag,
            type: df.inputType,
            id: df.idAttr,
            name: df.nameAttr,
            autocomplete: df.autocompleteAttr,
          }),
      );
      const effectiveName = df.nameAttr || df.idAttr || '';
      const effectiveLabel = df.linkedLabelTexts[0] || df.nearbyLabelText || '';
      return {
        key: `dom:${domForm.domIndex ?? 'unowned'}:${df.fieldIndex}:${effectiveName}`,
        fieldIndex: df.fieldIndex,
        hostOrigin: origin,
        name: effectiveName,
        domId: df.idAttr,
        domName: df.nameAttr,
        hasDomId: df.hasIdAttr,
        hasDomName: df.hasNameAttr,
        label: effectiveLabel,
        linkedLabelTexts: [...df.linkedLabelTexts],
        domNearbyLabel: df.nearbyLabelText,
        ariaLabel: df.ariaLabel,
        ariaLabelledBy: df.ariaLabelledBy,
        brokenAriaLabelledByIds: df.brokenAriaLabelledByIds
          ? [...df.brokenAriaLabelledByIds]
          : undefined,
        duplicateIdCount: df.duplicateIdCount,
        placeholder: df.placeholder,
        tag: df.tag,
        inputType: df.inputType,
        required: df.required,
        inputMode: df.inputMode,
        maxLength: df.maxLength,
        selector: df.selector,
        line: df.line,
        outerHtmlSnippet: df.outerHtmlSnippet,
        autocompleteAttr: df.autocompleteAttr !== null ? df.autocompleteAttr : undefined,
        autocompleteAttrPresent: df.autocompleteAttr !== null,
        isVisible: df.isVisible,
        heuristicMatches: [],
        fillAttempts: [],
        jsModifications: [],
        sources: ['dom-snapshot'],
        rawLogIds: [fieldRawId],
      };
    });

    const labelRawIds = domForm.labels.map((lbl) =>
      addRaw(
        'DOM',
        'DomLabel',
        lbl.outerHtmlSnippet || JSON.stringify({ text: lbl.text, for: lbl.htmlFor }),
      ),
    );

    forms.push({
      id: formId,
      markerIndex,
      markerLabel,
      origin,
      sourceFile: fileName,
      pageUrl: snapshot.url,
      pageTitle: snapshot.title,
      actionUrl: domForm.actionUrl,
      formName: domForm.nameAttr || domForm.idAttr || undefined,
      formAutocompleteAttr: domForm.autocompleteAttr,
      formRendererId: isSyntheticUnowned ? '0' : undefined,
      isSyntheticUnowned,
      frames: [],
      sources: ['dom-snapshot'],
      abortReasons: [],
      fillEvents: [],
      rationalizationNotes: [],
      submissionEvents: [],
      domLabels: domForm.labels.map((l) => ({ ...l })),
      devtoolsIssues: [],
      fields,
      rawLogIds: [formRawId, ...labelRawIds.slice(0, 6)],
    });
  }

  if (snapshot.unownedLabels && snapshot.unownedLabels.length > 0) {
    let synthetic = forms.find((f) => f.isSyntheticUnowned);
    const labelRawId = addRaw(
      'DOM',
      'UnownedDomLabels',
      JSON.stringify(snapshot.unownedLabels, null, 2),
    );
    if (!synthetic) {
      synthetic = {
        id: `m${markerIndex}-dom-unowned`,
        markerIndex,
        markerLabel,
        origin,
        sourceFile: fileName,
        pageUrl: snapshot.url,
        pageTitle: snapshot.title,
        formRendererId: '0',
        isSyntheticUnowned: true,
        frames: [],
        sources: ['dom-snapshot'],
        abortReasons: [],
        fillEvents: [],
        rationalizationNotes: [],
        submissionEvents: [],
        domLabels: [],
        devtoolsIssues: [],
        fields: [],
        rawLogIds: [labelRawId],
      };
      forms.push(synthetic);
    }
    synthetic.domLabels = [...(synthetic.domLabels ?? []), ...snapshot.unownedLabels];
  }

  if (snapshot.devtoolsIssues && snapshot.devtoolsIssues.length > 0) {
    for (const issue of snapshot.devtoolsIssues) {
      const issueRawId = addRaw('DevTools', issue.errorType, JSON.stringify(issue, null, 2));
      let target = matchIssueToForm(issue, forms);
      if (!target) {
        target = {
          id: `m${markerIndex}-dom-unowned`,
          markerIndex,
          markerLabel,
          origin,
          sourceFile: fileName,
          pageUrl: snapshot.url,
          pageTitle: snapshot.title,
          formRendererId: '0',
          isSyntheticUnowned: true,
          frames: [],
          sources: ['dom-snapshot'],
          abortReasons: [],
          fillEvents: [],
          rationalizationNotes: [],
          submissionEvents: [],
          domLabels: [],
          devtoolsIssues: [],
          fields: [],
          rawLogIds: [],
        };
        forms.push(target);
      }
      target.devtoolsIssues = [...(target.devtoolsIssues ?? []), { ...issue }];
      target.rawLogIds.push(issueRawId);
    }
  }

  const warnings: string[] = [];
  if (forms.length === 0) {
    const label = fileName || snapshot.url || 'input';
    const isJsonSnapshot = Boolean(fileName?.toLowerCase().endsWith('.json'));
    if (isJsonSnapshot) {
      const target = snapshot.url || label;
      warnings.push(
        `No forms or form controls were found in this live DOM snapshot ("${target}"). Make sure the form or modal is open and visible on screen before running the snippet (inputs inside Shadow DOM are not yet captured).`,
      );
    } else {
      warnings.push(
        `No forms or form controls were found in "${label}". If this page is rendered by client-side JavaScript (SPA), capture a live DOM snapshot from Chrome DevTools instead.`,
      );
    }
  }

  return {
    metadata: {
      sources: ['dom-snapshot'],
      fileNames: fileName ? [fileName] : [],
    },
    markers: [
      {
        index: markerIndex,
        label: markerLabel,
        forms,
      },
    ],
    rawLogs,
    warnings,
  };
}

/**
 * Self-contained browser snippet returning a `DomSnapshotDocument` object.
 * Run in Chrome DevTools Console (`copy((...)())`), Playwright (`page.evaluate`),
 * or CDP `Runtime.evaluate` to capture live DOM state for SPAs and dynamic modals.
 */
export const DOM_SNAPSHOT_COLLECTOR_SCRIPT = `(() => {
  const NON_FIELD = new Set(['submit', 'button', 'reset', 'image']);
  const LABELABLE = new Set(['button', 'input', 'meter', 'output', 'progress', 'select', 'textarea']);
  const GROUP_SEL = 'button, [role="radio"], [role="radiogroup"], [role="listbox"], [role="switch"], [role="checkbox"], [role="tablist"], [role="option"]';
  const clean = (el) => (el?.textContent || el?.innerText || '').replace(/\\s+/g, ' ').trim();
  const snippet = (el) => {
    const s = (el?.outerHTML || '').replace(/\\s+/g, ' ').trim();
    return s.length > 220 ? s.slice(0, 217) + '...' : s;
  };
  const normType = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'select') return { tag: 'select', inputType: el.hasAttribute('multiple') ? 'select-multiple' : 'select-one' };
    if (tag === 'textarea') return { tag: 'textarea', inputType: 'textarea' };
    return { tag: 'input', inputType: (el.getAttribute('type') || 'text').trim().toLowerCase() || 'text' };
  };
  const isLabelable = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'input') return (el.getAttribute('type') || 'text').trim().toLowerCase() !== 'hidden';
    return LABELABLE.has(tag) || tag.includes('-');
  };
  const isField = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'select' || tag === 'textarea') return true;
    if (tag !== 'input') return false;
    return !NON_FIELD.has((el.getAttribute('type') || 'text').trim().toLowerCase() || 'text');
  };
  const ownerForm = (el) => {
    const fa = el.getAttribute('form')?.trim();
    if (fa) {
      const f = document.getElementById(fa);
      if (f && f.tagName.toLowerCase() === 'form') return f;
    }
    return el.closest('form');
  };
  const idCounts = new Map();
  for (const el of document.querySelectorAll('[id]')) {
    const id = el.getAttribute('id') || '';
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  }
  const formEls = Array.from(document.querySelectorAll('form'));
  const formIdxMap = new Map(formEls.map((f, i) => [f, i]));
  const controlsByForm = new Map();
  for (const el of Array.from(document.querySelectorAll('input, select, textarea')).filter(isField)) {
    const owner = ownerForm(el);
    const fIdx = owner ? (formIdxMap.get(owner) ?? null) : null;
    const arr = controlsByForm.get(fIdx) || [];
    arr.push(el);
    controlsByForm.set(fIdx, arr);
  }
  const linkedLabels = new Map();
  const nearbyLabels = new Map();
  const labelsByForm = new Map();
  const findNearby = (lbl, owner) => {
    const ok = (el) => isField(el) && normType(el).inputType !== 'hidden' && ownerForm(el) === owner;
    const sib = lbl.nextElementSibling;
    if (sib) {
      if (ok(sib)) return sib;
      const nested = Array.from(sib.querySelectorAll('input, select, textarea')).filter(ok);
      if (nested.length === 1) return nested[0];
    }
    const p = lbl.parentElement;
    if (p && p.tagName.toLowerCase() !== 'form' && p.tagName.toLowerCase() !== 'body') {
      const lbls = p.querySelectorAll('label');
      const ctrls = Array.from(p.querySelectorAll('input, select, textarea')).filter(ok);
      if (lbls.length === 1 && ctrls.length === 1) return ctrls[0];
    }
    return null;
  };
  const isGroupHeading = (lbl) => {
    const sib = lbl.nextElementSibling;
    if (sib && (sib.matches(GROUP_SEL) || sib.querySelector(GROUP_SEL))) {
      if (!sib.matches('input:not([type="hidden"]), select, textarea') && !sib.querySelector('input:not([type="hidden"]), select, textarea')) return true;
    }
    const p = lbl.parentElement;
    if (p && p.tagName.toLowerCase() !== 'form' && p.tagName.toLowerCase() !== 'body') {
      if (!p.querySelector('input:not([type="hidden"]), select, textarea') && p.querySelectorAll(GROUP_SEL).length >= 1) return true;
    }
    return false;
  };
  const escAttr = (v) => v.replace(/\\\\/g, '\\\\\\\\').replace(/"/g, '\\\\"');
  const idSel = (tag, id) => (/^[A-Za-z_-][A-Za-z0-9_-]*$/.test(id) ? tag + '#' + id : tag + '[id="' + escAttr(id) + '"]');
  const sibSeg = (el) => {
    const tag = el.tagName.toLowerCase();
    const p = el.parentElement;
    if (!p) return tag;
    const same = Array.from(p.children).filter((c) => c.tagName.toLowerCase() === tag);
    return same.length <= 1 ? tag : tag + ':nth-of-type(' + (same.indexOf(el) + 1) + ')';
  };
  const cssSel = (el, formEl) => {
    const tag = el.tagName.toLowerCase();
    let prefix = '';
    if (formEl) {
      const fId = formEl.getAttribute('id')?.trim();
      const fName = formEl.getAttribute('name')?.trim();
      if (fId && idCounts.get(fId) === 1) prefix = idSel('form', fId);
      else if (fName) prefix = 'form[name="' + escAttr(fName) + '"]';
      else prefix = formEls.length <= 1 ? 'form' : sibSeg(formEl);
    }
    const idAttr = (el.getAttribute('id') || '').trim();
    if (idAttr && idCounts.get(idAttr) === 1) return prefix ? prefix + ' ' + idSel(tag, idAttr) : idSel(tag, idAttr);
    const scope = formEl || document;
    const nameAttr = (el.getAttribute('name') || '').trim();
    if (nameAttr && Array.from(scope.querySelectorAll(tag)).filter((n) => (n.getAttribute('name') || '').trim() === nameAttr).length === 1) {
      const ns = tag + '[name="' + escAttr(nameAttr) + '"]';
      return prefix ? prefix + ' ' + ns : ns;
    }
    const parts = [];
    let cur = el;
    while (cur && cur !== formEl && cur.tagName.toLowerCase() !== 'body' && parts.length < 6) {
      parts.unshift(sibSeg(cur));
      cur = cur.parentElement;
    }
    const rel = parts.join(' > ');
    return prefix ? prefix + ' > ' + rel : rel;
  };
  for (const lbl of document.querySelectorAll('label')) {
    const text = clean(lbl);
    const htmlFor = lbl.getAttribute('for');
    const owner = lbl.closest('form');
    const formDomIndex = owner ? (formIdxMap.get(owner) ?? null) : null;
    let hasNestedControl = false;
    let targetExists;
    let targetIsLabelable;
    let matchesNameInsteadOfId;
    let looksLikeGroupHeading;
    let nearbyFieldIndex;
    if (htmlFor !== null) {
      const tf = htmlFor.trim();
      if (tf) {
        const target = document.getElementById(tf);
        targetExists = Boolean(target);
        if (target) {
          targetIsLabelable = isLabelable(target);
          if (isField(target)) {
            const arr = linkedLabels.get(target) || [];
            if (text) arr.push(text);
            linkedLabels.set(target, arr);
          }
        } else {
          matchesNameInsteadOfId = Array.from(document.querySelectorAll('[name]')).some((n) => n.getAttribute('name') === tf);
        }
      }
    } else {
      const nested = Array.from(lbl.querySelectorAll('input, select, textarea, button, meter, output, progress')).find(isLabelable);
      hasNestedControl = Boolean(nested);
      if (nested && isField(nested)) {
        const arr = linkedLabels.get(nested) || [];
        if (text) arr.push(text);
        linkedLabels.set(nested, arr);
      } else if (!hasNestedControl) {
        const nearby = findNearby(lbl, owner);
        if (nearby) {
          const no = ownerForm(nearby);
          const nfi = no ? (formIdxMap.get(no) ?? null) : null;
          const idx = (controlsByForm.get(nfi) || []).indexOf(nearby);
          if (idx >= 0) {
            nearbyFieldIndex = idx;
            if (text && !nearbyLabels.has(nearby)) nearbyLabels.set(nearby, text);
          }
        } else if (isGroupHeading(lbl)) {
          looksLikeGroupHeading = true;
        }
      }
    }
    const arr = labelsByForm.get(formDomIndex) || [];
    arr.push({
      text,
      htmlFor,
      hasNestedControl,
      ...(targetExists !== undefined ? { targetExists } : {}),
      ...(targetIsLabelable !== undefined ? { targetIsLabelable } : {}),
      ...(matchesNameInsteadOfId !== undefined ? { matchesNameInsteadOfId } : {}),
      ...(looksLikeGroupHeading ? { looksLikeGroupHeading } : {}),
      ...(nearbyFieldIndex !== undefined ? { nearbyFieldIndex } : {}),
      formDomIndex,
      selector: cssSel(lbl, owner),
      outerHtmlSnippet: snippet(lbl),
    });
    labelsByForm.set(formDomIndex, arr);
  }
  const buildFields = (els) => els.map((el, fieldIndex) => {
    const { tag, inputType } = normType(el);
    const idAttr = (el.getAttribute('id') || '').trim();
    const nameAttr = (el.getAttribute('name') || '').trim();
    const acRaw = el.getAttribute('autocomplete');
    const ariaLabelledBy = el.getAttribute('aria-labelledby')?.trim() || undefined;
    const brokenIds = ariaLabelledBy ? ariaLabelledBy.split(/\\s+/).filter((id) => id && !document.getElementById(id)) : [];
    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { width: 1, height: 1 };
    const isVisible = inputType !== 'hidden' && !el.hasAttribute('hidden') && !el.closest('[hidden]') && rect.width > 0 && rect.height > 0;
    const ml = el.getAttribute('maxlength');
    const maxLen = ml ? Number.parseInt(ml, 10) : NaN;
    return {
      fieldIndex,
      tag,
      inputType,
      idAttr,
      nameAttr,
      hasIdAttr: Boolean(idAttr),
      hasNameAttr: Boolean(nameAttr),
      autocompleteAttr: acRaw,
      ...(el.getAttribute('placeholder')?.trim() ? { placeholder: el.getAttribute('placeholder').trim() } : {}),
      ...(el.getAttribute('aria-label')?.trim() ? { ariaLabel: el.getAttribute('aria-label').trim() } : {}),
      ...(ariaLabelledBy ? { ariaLabelledBy } : {}),
      ...(brokenIds.length > 0 ? { brokenAriaLabelledByIds: brokenIds } : {}),
      linkedLabelTexts: linkedLabels.get(el) || [],
      ...(nearbyLabels.has(el) ? { nearbyLabelText: nearbyLabels.get(el) } : {}),
      ...(idAttr ? { duplicateIdCount: idCounts.get(idAttr) || 1 } : {}),
      isVisible,
      ...(el.hasAttribute('disabled') ? { disabled: true } : {}),
      ...(el.hasAttribute('readonly') ? { readOnly: true } : {}),
      ...(el.hasAttribute('required') ? { required: true } : {}),
      ...(el.getAttribute('inputmode')?.trim() ? { inputMode: el.getAttribute('inputmode').trim() } : {}),
      ...(!Number.isNaN(maxLen) ? { maxLength: maxLen } : {}),
      selector: cssSel(el, ownerForm(el)),
      outerHtmlSnippet: snippet(el),
    };
  });
  const forms = formEls.map((formEl, domIndex) => ({
    domIndex,
    ...(formEl.getAttribute('id')?.trim() ? { idAttr: formEl.getAttribute('id').trim() } : {}),
    ...(formEl.getAttribute('name')?.trim() ? { nameAttr: formEl.getAttribute('name').trim() } : {}),
    ...(formEl.getAttribute('action')?.trim() ? { actionUrl: formEl.getAttribute('action').trim() } : {}),
    ...(formEl.getAttribute('method')?.trim() ? { method: formEl.getAttribute('method').trim().toLowerCase() } : {}),
    autocompleteAttr: formEl.getAttribute('autocomplete'),
    fields: buildFields(controlsByForm.get(domIndex) || []),
    labels: labelsByForm.get(domIndex) || [],
    submitButtons: Array.from(formEl.querySelectorAll('button, input[type="submit"]')).map((b) => ({
      text: clean(b) || b.getAttribute('value')?.trim() || '',
      type: b.getAttribute('type')?.trim().toLowerCase() || (b.tagName.toLowerCase() === 'button' ? 'submit' : ''),
    })),
  }));
  const unownedControls = controlsByForm.get(null) || [];
  const unownedLabels = labelsByForm.get(null) || [];
  if (unownedControls.length > 0) {
    forms.push({ domIndex: null, fields: buildFields(unownedControls), labels: unownedLabels });
  }
  return {
    format: 'good-form-dom-snapshot',
    version: 1,
    url: location.href,
    origin: location.origin,
    title: document.title || undefined,
    capturedAt: new Date().toISOString(),
    forms,
    ...(unownedControls.length === 0 && unownedLabels.length > 0 ? { unownedLabels } : {}),
  };
})()`;

/**
 * Chrome DevTools Console wrapper around `DOM_SNAPSHOT_COLLECTOR_SCRIPT`.
 * Copies pretty-printed JSON to the clipboard when `copy()` is available,
 * logs a clear summary message, and returns the snapshot object instead of `undefined`.
 */
export const DOM_SNAPSHOT_DEVTOOLS_SNIPPET = `(() => {
  const snapshot = ${DOM_SNAPSHOT_COLLECTOR_SCRIPT};
  const fieldCount = snapshot.forms.reduce((sum, form) => sum + form.fields.length, 0);
  if (typeof copy === 'function') {
    copy(JSON.stringify(snapshot, null, 2));
    console.info(
      \`[good-form] Copied DOM snapshot (\${snapshot.forms.length} form(s), \${fieldCount} field(s)) to clipboard. Paste it into good-form.\`,
    );
  } else {
    console.info(
      \`[good-form] Captured DOM snapshot (\${snapshot.forms.length} form(s), \${fieldCount} field(s)). Right-click the object below and choose "Copy object".\`,
    );
  }
  return snapshot;
})()`;
