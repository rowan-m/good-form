import { parseAutofillInternalsDocument } from './autofill.js';
import { correlateSessions } from './correlate.js';
import { detectLogSource } from './detect.js';
import { parseDocument } from './dom.js';
import {
  collectDomSnapshotFromDocument,
  isDomSnapshotJson,
  parseDomSnapshot,
  tryParseDomSnapshotJson,
  type CollectDomSnapshotOptions,
} from './dom-snapshot.js';
import { parsePasswordManagerInternalsDocument } from './password-manager.js';
import type {
  HtmlDocumentParser,
  LogSourceKind,
  ParseOptions,
  RawLogFileInput,
  SessionModel,
} from './types.js';

export * from './types.js';
export { detectLogSource } from './detect.js';
export { parseAutofillInternalsDocument } from './autofill.js';
export { parsePasswordManagerInternalsDocument } from './password-manager.js';
export {
  collectDomSnapshotFromDocument,
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  DOM_SNAPSHOT_DEVTOOLS_SNIPPET,
  isDomSnapshotJson,
  parseDomSnapshot,
  tryParseDomSnapshotJson,
  type CollectDomSnapshotOptions,
} from './dom-snapshot.js';
export { correlateSessions } from './correlate.js';

export function detectInternalsLogKind(
  content: string,
  parseHtml?: HtmlDocumentParser,
): LogSourceKind | null {
  if (isDomSnapshotJson(content)) {
    return 'dom-snapshot';
  }
  const doc = parseDocument(content, parseHtml);
  return detectLogSource(doc);
}

function hasFormMarkup(doc: Document): boolean {
  return Boolean(doc.querySelector('form, input, select, textarea, label'));
}

export function parseInternalsHtml(content: string, options: ParseOptions = {}): SessionModel {
  const domSnapshot = tryParseDomSnapshotJson(content);
  if (domSnapshot) {
    return parseDomSnapshot(domSnapshot, options.fileName);
  }

  const doc = parseDocument(content, options.parseHtml);
  const kind = detectLogSource(doc);

  if (kind === 'autofill-internals') {
    return parseAutofillInternalsDocument(doc, options.fileName);
  }
  if (kind === 'password-manager-internals') {
    return parsePasswordManagerInternalsDocument(doc, options.fileName);
  }
  if (hasFormMarkup(doc)) {
    const isPasted = !options.fileName || options.fileName === 'Pasted HTML';
    const defaultUrl = isPasted ? 'Pasted HTML' : `file://${options.fileName}`;
    const snapshot = collectDomSnapshotFromDocument(doc, {
      url: options.url ?? defaultUrl,
      rawHtml: content,
    });
    return parseDomSnapshot(snapshot, options.fileName);
  }

  const fileSuffix = options.fileName ? ` in "${options.fileName}"` : '';
  throw new Error(
    `Unrecognised input format${fileSuffix}. Pass an exported HTML log from chrome://autofill-internals or chrome://password-manager-internals, a good-form DOM snapshot JSON, or an HTML snippet containing form controls.`,
  );
}

export function parsePageHtmlAsDomSnapshot(
  html: string,
  options: ParseOptions & CollectDomSnapshotOptions = {},
): SessionModel {
  const doc = parseDocument(html, options.parseHtml);
  const snapshot = collectDomSnapshotFromDocument(doc, {
    url: options.url,
    markerIndex: options.markerIndex,
    markerLabel: options.markerLabel,
    devtoolsIssues: options.devtoolsIssues,
    rawHtml: options.rawHtml ?? html,
  });
  return parseDomSnapshot(snapshot, options.fileName);
}

export function parseInternalsSession(
  files: RawLogFileInput[],
  parseHtml?: HtmlDocumentParser,
): SessionModel {
  const parsed = files.map((file) =>
    parseInternalsHtml(file.html, { fileName: file.fileName, parseHtml }),
  );
  return correlateSessions(parsed);
}
