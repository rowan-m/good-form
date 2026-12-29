import { cleanText, extractOrigin, normalizeSignature } from './dom.js';
import { extractVersionInfo } from './detect.js';
import type {
  FieldRecord,
  FormTimeline,
  MarkerBucket,
  PasswordManagerParseOutput,
  RawLogEntry,
  SessionModel,
} from './types.js';

interface ParsedPmFormBlock {
  kind: 'password-form' | 'parsing-input' | 'server-predictions';
  formSignature?: string;
  alternativeFormSignature?: string;
  structuralFormSignature?: string;
  origin: string;
  pageUrl?: string;
  actionUrl?: string;
  formName?: string;
  formRendererId?: string;
  fields: FieldRecord[];
}

function parsePmFieldLine(line: string, index: number, rawLogId: string): FieldRecord | null {
  // Example:
  // email: signature=1029417091, type=email, renderer_id=2, visible, empty, autocomplete=username_email, Server Type= EMAIL_ADDRESS, All Server Predictions= [EMAIL_ADDRESS]
  const colonIdx = line.indexOf(':');
  if (colonIdx === -1) return null;
  const name = line.slice(0, colonIdx).trim();
  const rest = line.slice(colonIdx + 1).trim();
  if (!rest.includes('signature=') && !rest.includes('renderer_id=')) return null;

  const sig = normalizeSignature(rest.match(/\bsignature=(\d+)/)?.[1]);
  const inputType = rest.match(/\btype=([^,\s]+)/)?.[1];
  const rendererId = rest.match(/\brenderer_id=(\d+)/)?.[1];
  const acMatch = rest.match(/\bautocomplete=([^,\s]+)/);
  // Chrome encodes spaces in autocomplete attributes as underscores in GPM logs (e.g. username_email)
  const autocompleteAttr = acMatch?.[1];
  let isVisible: boolean | undefined;
  if (/\bvisible\b/.test(rest)) isVisible = true;
  else if (/\binvisible\b/.test(rest)) isVisible = false;

  let isEmpty: boolean | undefined;
  if (/\bempty\b/.test(rest)) isEmpty = true;
  else if (/\bnon-empty\b/.test(rest)) isEmpty = false;

  const serverType = rest.match(/Server Type=\s*([^,\n]+)/i)?.[1]?.trim();
  const allPredRaw = rest.match(/All Server Predictions=\s*\[([^\]]*)\]/i)?.[1];
  const allServerPredictions = allPredRaw
    ? allPredRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  let key: string;
  if (rendererId) {
    key = `rid::${rendererId}`;
  } else if (sig) {
    key = `sig:${sig}:${index}`;
  } else {
    key = `idx:${index}:${name}`;
  }

  return {
    key,
    fieldIndex: index,
    rendererId,
    fieldSignature: sig,
    name,
    label: '',
    inputType,
    autocompleteAttr,
    isVisible,
    isEmpty,
    serverType,
    allServerPredictions,
    heuristicMatches: [],
    fillAttempts: [],
    jsModifications: [],
    sources: ['password-manager-internals'],
    rawLogIds: [rawLogId],
  };
}

function parsePmFormBlock(text: string, rawLogId: string): ParsedPmFormBlock | null {
  let kind: ParsedPmFormBlock['kind'] | null = null;
  if (text.startsWith('Form is a password form:')) kind = 'password-form';
  else if (text.startsWith('Form parsing input:')) kind = 'parsing-input';
  else if (text.startsWith('Server predictions:')) kind = 'server-predictions';
  if (!kind) return null;

  const lines = text.split('\n').map((l) => l.trim());
  let formSignature: string | undefined;
  let alternativeFormSignature: string | undefined;
  let structuralFormSignature: string | undefined;
  let origin = 'unknown';
  let pageUrl: string | undefined;
  let actionUrl: string | undefined;
  let formName: string | undefined;
  let formRendererId: string | undefined;
  const fields: FieldRecord[] = [];
  let inFields = false;

  for (const line of lines) {
    if (!line || line === '{' || line === '}') continue;
    if (line.startsWith('Form fields:')) {
      inFields = true;
      continue;
    }
    if (inFields) {
      const f = parsePmFieldLine(line, fields.length, rawLogId);
      if (f) fields.push(f);
      continue;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const k = line.slice(0, colonIdx).trim().toLowerCase();
    const v = line.slice(colonIdx + 1).trim();
    if (k === 'signature of form') formSignature = normalizeSignature(v);
    else if (k === 'alternative signature of form')
      alternativeFormSignature = normalizeSignature(v);
    else if (k === 'structural signature of form') structuralFormSignature = normalizeSignature(v);
    else if (k === 'origin' || k === 'main frame origin') {
      if (v && origin === 'unknown') {
        origin = extractOrigin(v);
        if (/^https?:\/\//i.test(v)) pageUrl = v;
      }
    } else if (k === 'action') {
      if (v && v !== 'Invalid URL') actionUrl = v;
    } else if (k === 'form name') {
      formName = v || undefined;
    } else if (k === 'form renderer id') {
      formRendererId = v || undefined;
    }
  }

  return {
    kind,
    formSignature,
    alternativeFormSignature,
    structuralFormSignature,
    origin,
    pageUrl,
    actionUrl,
    formName,
    formRendererId,
    fields,
  };
}

function parsePmOutputBlock(
  text: string,
  rawLogId: string,
): {
  origin: string;
  pageUrl?: string;
  actionUrl?: string;
  output: PasswordManagerParseOutput;
} | null {
  if (!text.startsWith('Form parsing output:')) return null;

  const getVal = (label: string): string | undefined => {
    const re = new RegExp(`^\\s*${label}\\s*:\\s*(.*?)\\s*,?\\s*$`, 'mi');
    const val = text.match(re)?.[1]?.trim();
    return val ? val : undefined;
  };

  const origin = extractOrigin(getVal('Origin') ?? getVal('Signon realm'));
  const actionUrl = getVal('Action');
  const output: PasswordManagerParseOutput = {
    usernameElement: getVal('Username element'),
    usernameRendererId: getVal('Username element renderer id'),
    passwordElement: getVal('Password element'),
    passwordRendererId: getVal('Password element renderer id'),
    newPasswordElement: getVal('New password element'),
    newPasswordRendererId: getVal('New password element renderer id'),
    confirmationPasswordElement: getVal('Confirmation password element'),
    confirmationPasswordRendererId: getVal('Confirmation password element renderer id'),
    rawLogId,
  };

  return { origin, actionUrl, output };
}

function mergePmField(existing: FieldRecord, incoming: FieldRecord): void {
  if (incoming.fieldSignature && !existing.fieldSignature) {
    existing.fieldSignature = incoming.fieldSignature;
  }
  if (incoming.rendererId && !existing.rendererId) existing.rendererId = incoming.rendererId;
  if (incoming.name && !existing.name) existing.name = incoming.name;
  if (incoming.inputType && !existing.inputType) existing.inputType = incoming.inputType;
  if (incoming.autocompleteAttr !== undefined)
    existing.autocompleteAttr = incoming.autocompleteAttr;
  if (incoming.isVisible !== undefined) existing.isVisible = incoming.isVisible;
  if (incoming.isEmpty !== undefined) existing.isEmpty = incoming.isEmpty;
  if (incoming.serverType) existing.serverType = incoming.serverType;
  if (incoming.allServerPredictions) existing.allServerPredictions = incoming.allServerPredictions;
  for (const id of incoming.rawLogIds) {
    if (!existing.rawLogIds.includes(id)) existing.rawLogIds.push(id);
  }
}

function applyOutputRoles(form: FormTimeline, output: PasswordManagerParseOutput): void {
  const assign = (
    rid: string | undefined,
    name: string | undefined,
    role: NonNullable<FieldRecord['pmRole']>,
  ) => {
    if (!rid || rid === '0') return;
    const match =
      form.fields.find((f) => f.rendererId === rid) ??
      (name ? form.fields.find((f) => f.name === name) : undefined);
    if (match) match.pmRole = role;
  };

  assign(output.usernameRendererId, output.usernameElement, 'username');
  assign(output.passwordRendererId, output.passwordElement, 'password');
  assign(output.newPasswordRendererId, output.newPasswordElement, 'new-password');
  assign(
    output.confirmationPasswordRendererId,
    output.confirmationPasswordElement,
    'confirmation-password',
  );
}

export function parsePasswordManagerInternalsDocument(
  doc: Document,
  fileName?: string,
): SessionModel {
  const versionInfo = extractVersionInfo(doc);
  const rawLogs: Record<string, RawLogEntry> = {};
  const warnings: string[] = [];

  const markers: MarkerBucket[] = [];
  let currentMarker: MarkerBucket = { index: 0, label: 'Before first marker', forms: [] };
  markers.push(currentMarker);

  const formMap = new Map<string, FormTimeline>();
  let lastParsedForm: FormTimeline | undefined;
  let logSeq = 0;

  const container = doc.querySelector('#log-entries') ?? doc.body;
  const children = container ? Array.from(container.children) : [];

  for (const el of children) {
    const classList = (el.getAttribute('class') ?? '').split(/\s+/);
    if (classList.includes('marker')) {
      const label = cleanText(el) || `Marker #${markers.length}`;
      currentMarker = { index: markers.length, label, forms: [] };
      markers.push(currentMarker);
      lastParsedForm = undefined;
      continue;
    }

    if (el.tagName.toLowerCase() !== 'div') continue;
    const text = cleanText(el);
    if (!text) continue;

    const rawLogId = `pwm-${++logSeq}`;
    rawLogs[rawLogId] = {
      id: rawLogId,
      source: 'password-manager-internals',
      markerIndex: currentMarker.index,
      text,
      html: el.outerHTML,
    };

    const formBlock = parsePmFormBlock(text, rawLogId);
    if (formBlock) {
      const formIdPart = formBlock.formSignature ?? `rid:${formBlock.formRendererId ?? 'unknown'}`;
      const key = `${currentMarker.index}|${formBlock.origin}|${formIdPart}`;
      let form = formMap.get(key);
      if (!form) {
        form = {
          id: `pwm-m${currentMarker.index}-f${currentMarker.forms.length + 1}`,
          markerIndex: currentMarker.index,
          markerLabel: currentMarker.label,
          origin: formBlock.origin,
          sourceFile: fileName,
          pageUrl: formBlock.pageUrl,
          actionUrl: formBlock.actionUrl,
          formName: formBlock.formName,
          formRendererId: formBlock.formRendererId,
          isSyntheticUnowned: formBlock.formRendererId === '0',
          formSignature: formBlock.formSignature,
          alternativeFormSignature: formBlock.alternativeFormSignature,
          structuralFormSignature: formBlock.structuralFormSignature,
          frames: [formBlock.origin],
          sources: ['password-manager-internals'],
          abortReasons: [],
          fillEvents: [],
          rationalizationNotes: [],
          submissionEvents: [],
          fields: [],
          rawLogIds: [],
        };
        formMap.set(key, form);
        currentMarker.forms.push(form);
      }

      if (formBlock.formRendererId !== undefined && form.formRendererId === undefined) {
        form.formRendererId = formBlock.formRendererId;
        form.isSyntheticUnowned = formBlock.formRendererId === '0';
      }
      if (formBlock.formName && !form.formName) form.formName = formBlock.formName;
      if (formBlock.actionUrl && !form.actionUrl) form.actionUrl = formBlock.actionUrl;
      for (const f of formBlock.fields) {
        const existing = form.fields.find(
          (x) =>
            (f.rendererId && x.rendererId === f.rendererId) ||
            (f.fieldSignature && x.fieldSignature === f.fieldSignature && x.name === f.name),
        );
        if (existing) mergePmField(existing, f);
        else form.fields.push(f);
      }
      if (!form.rawLogIds.includes(rawLogId)) form.rawLogIds.push(rawLogId);
      if (formBlock.kind === 'parsing-input' || formBlock.kind === 'password-form') {
        lastParsedForm = form;
      }
      continue;
    }

    const outBlock = parsePmOutputBlock(text, rawLogId);
    if (outBlock) {
      const target =
        lastParsedForm ?? currentMarker.forms.find((f) => f.origin === outBlock.origin);
      if (target) {
        target.pmParsingOutput = outBlock.output;
        applyOutputRoles(target, outBlock.output);
        if (!target.rawLogIds.includes(rawLogId)) target.rawLogIds.push(rawLogId);
      }
      continue;
    }

    if (/^(Decision|Message:\s*PasswordManager::OnPasswordFormSubmitted)/i.test(text)) {
      const target = lastParsedForm ?? currentMarker.forms.at(-1);
      if (target && /drop|not saving|save prompt|never/i.test(text)) {
        target.submissionEvents.push({
          kind: 'pm-decision',
          detail: text,
          rawLogId,
        });
        if (!target.rawLogIds.includes(rawLogId)) target.rawLogIds.push(rawLogId);
      }
    }
  }

  const nonEmptyMarkers = markers.filter((m, idx) => idx > 0 || m.forms.length > 0);
  const finalMarkers = nonEmptyMarkers.length > 0 ? nonEmptyMarkers : markers;

  return {
    metadata: {
      sources: ['password-manager-internals'],
      ...versionInfo,
      fileNames: fileName ? [fileName] : [],
    },
    markers: finalMarkers,
    rawLogs,
    warnings,
  };
}
