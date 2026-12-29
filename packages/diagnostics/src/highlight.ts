import type { Finding } from './types.js';

export interface CodeSpan {
  text: string;
  kind: 'plain' | 'del' | 'add';
}

export interface FindingDiffView {
  currentSource: 'html' | 'chrome-log' | null;
  currentLines: CodeSpan[][];
  fixKind: 'html' | 'js' | null;
  fixLines: CodeSpan[][];
}

interface ScannedAttr {
  name: string;
  value: string;
  start: number;
  end: number;
}

interface ScannedTag {
  tagName: string;
  start: number;
  end: number;
  attrs: Map<string, ScannedAttr>;
}

interface TextRange {
  start: number;
  end: number;
}

const BOOLEAN_ATTRS = new Set(['required', 'disabled', 'readonly', 'multiple', 'hidden']);

function isJsSnippet(text: string): boolean {
  const trimmed = text.trimStart();
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('input.') ||
    trimmed.startsWith('form.') ||
    trimmed.startsWith('const ')
  );
}

function isAttrNameChar(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '-' ||
    ch === '_' ||
    ch === ':'
  );
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function readAttrValue(
  line: string,
  start: number,
  closePos: number,
): { value: string; nextPos: number } {
  let i = start;
  while (i < closePos && isWhitespace(line.charAt(i))) i += 1;
  const quote = line.charAt(i);
  if (quote === '"' || quote === "'") {
    i += 1;
    const valStart = i;
    while (i < closePos && line.charAt(i) !== quote) i += 1;
    const value = line.slice(valStart, i);
    return { value, nextPos: i < closePos ? i + 1 : i };
  }
  const valStart = i;
  while (i < closePos && !isWhitespace(line.charAt(i)) && line.charAt(i) !== '>') i += 1;
  return { value: line.slice(valStart, i), nextPos: i };
}

function scanTagAttrs(line: string, openPos: number, closePos: number): Map<string, ScannedAttr> {
  const attrs = new Map<string, ScannedAttr>();
  let i = openPos;
  while (i < closePos) {
    while (i < closePos && (isWhitespace(line.charAt(i)) || line.charAt(i) === '/')) i += 1;
    if (i >= closePos) break;
    const attrStart = i;
    while (i < closePos && isAttrNameChar(line.charAt(i))) i += 1;
    if (i === attrStart) {
      i += 1;
      continue;
    }
    const name = line.slice(attrStart, i).toLowerCase();
    while (i < closePos && isWhitespace(line.charAt(i))) i += 1;
    let value = '';
    let attrEnd = i;
    if (i < closePos && line.charAt(i) === '=') {
      const parsed = readAttrValue(line, i + 1, closePos);
      value = parsed.value;
      i = parsed.nextPos;
      attrEnd = i;
    }
    attrs.set(name, { name, value, start: attrStart, end: attrEnd });
  }
  return attrs;
}

function findTagClosePos(line: string, startPos: number): number {
  let pos = startPos;
  let quoteChar = '';
  while (pos < line.length) {
    const ch = line.charAt(pos);
    if (quoteChar) {
      if (ch === quoteChar) quoteChar = '';
    } else if (ch === '"' || ch === "'") {
      quoteChar = ch;
    } else if (ch === '>') {
      return pos;
    }
    pos += 1;
  }
  return -1;
}

function scanOpeningTags(line: string): ScannedTag[] {
  const tags: ScannedTag[] = [];
  let i = 0;
  while (i < line.length) {
    const lt = line.indexOf('<', i);
    if (lt < 0) break;
    const nextCh = line.charAt(lt + 1);
    if (nextCh === '/' || nextCh === '!') {
      const gt = line.indexOf('>', lt + 2);
      i = gt < 0 ? line.length : gt + 1;
      continue;
    }
    let pos = lt + 1;
    while (pos < line.length && isAttrNameChar(line.charAt(pos))) pos += 1;
    const tagName = line.slice(lt + 1, pos).toLowerCase();
    if (!tagName) {
      i = lt + 1;
      continue;
    }
    const closePos = findTagClosePos(line, pos);
    if (closePos < 0) break;
    const attrs = scanTagAttrs(line, pos, closePos);
    tags.push({ tagName, start: lt, end: closePos + 1, attrs });
    i = closePos + 1;
  }
  return tags;
}

function normalizeAttrValue(name: string, value: string): string {
  if (BOOLEAN_ATTRS.has(name)) {
    return value === '' || value.toLowerCase() === name ? 'true' : value;
  }
  return value.trim();
}

function findSubstringRanges(line: string, tokens: string[] | undefined): TextRange[] {
  if (!tokens || tokens.length === 0) return [];
  const ranges: TextRange[] = [];
  for (const token of tokens) {
    if (!token) continue;
    let searchFrom = 0;
    while (searchFrom < line.length) {
      const idx = line.indexOf(token, searchFrom);
      if (idx < 0) break;
      ranges.push({ start: idx, end: idx + token.length });
      searchFrom = idx + token.length;
    }
  }
  return ranges;
}

function mergeRanges(ranges: TextRange[]): TextRange[] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextRange[] = [sorted[0]!];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged.at(-1)!;
    const curr = sorted.at(i)!;
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function sliceLineSpans(line: string, ranges: TextRange[], kind: 'del' | 'add'): CodeSpan[] {
  if (!line) return [{ text: '', kind: 'plain' }];
  const merged = mergeRanges(ranges);
  if (merged.length === 0) return [{ text: line, kind: 'plain' }];

  const spans: CodeSpan[] = [];
  let cursor = 0;
  for (const r of merged) {
    if (r.start > cursor) {
      spans.push({ text: line.slice(cursor, r.start), kind: 'plain' });
    }
    if (r.end > r.start) {
      spans.push({ text: line.slice(r.start, r.end), kind });
    }
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < line.length) {
    spans.push({ text: line.slice(cursor), kind: 'plain' });
  }
  return spans;
}

function collectTagsByName(lines: string[]): Map<string, ScannedTag[]> {
  const byTag = new Map<string, ScannedTag[]>();
  for (const line of lines) {
    for (const tag of scanOpeningTags(line)) {
      const list = byTag.get(tag.tagName) ?? [];
      list.push(tag);
      byTag.set(tag.tagName, list);
    }
  }
  return byTag;
}

function computeHtmlLineDiffRanges(
  line: string,
  otherTagsByName: Map<string, ScannedTag[]>,
  mode: 'problem' | 'fix',
): TextRange[] {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('<!--') || trimmed.startsWith('//')) return [];

  const tags = scanOpeningTags(line);
  if (tags.length === 0) return [];

  const ranges: TextRange[] = [];
  for (const tag of tags) {
    const peerTags = otherTagsByName.get(tag.tagName);
    if (!peerTags || peerTags.length === 0) {
      // Fix introduces a brand-new element (e.g. adding <label for="..."> above an <input>).
      if (mode === 'fix' && otherTagsByName.size > 0) {
        ranges.push({ start: tag.start, end: line.trimEnd().length });
      }
      continue;
    }

    // Compare against the closest peer tag of the same tagName (prefer matching name/id if multiple).
    const peer =
      peerTags.find((candidate) => {
        const myName = tag.attrs.get('name')?.value;
        const myId = tag.attrs.get('id')?.value;
        return (
          (myName && candidate.attrs.get('name')?.value === myName) ||
          (myId && candidate.attrs.get('id')?.value === myId)
        );
      }) ?? peerTags[0]!;

    for (const [attrName, attr] of tag.attrs) {
      const peerAttr = peer.attrs.get(attrName);
      if (
        !peerAttr ||
        normalizeAttrValue(attrName, attr.value) !== normalizeAttrValue(attrName, peerAttr.value)
      ) {
        ranges.push({ start: attr.start, end: attr.end });
      }
    }
  }
  return ranges;
}

export function buildFindingDiffSpans(
  finding: Pick<
    Finding,
    'matchedHtml' | 'observedCode' | 'fixSnippet' | 'problemHighlights' | 'fixHighlights'
  >,
): FindingDiffView {
  const currentText = finding.matchedHtml || finding.observedCode || '';
  let currentSource: FindingDiffView['currentSource'] = null;
  if (finding.matchedHtml) currentSource = 'html';
  else if (finding.observedCode) currentSource = 'chrome-log';

  const fixText = finding.fixSnippet ?? '';
  let fixKind: FindingDiffView['fixKind'] = null;
  if (fixText) {
    fixKind = isJsSnippet(fixText) ? 'js' : 'html';
  }

  const rawCurrentLines = currentText ? currentText.split('\n') : [];
  const rawFixLines = fixText ? fixText.split('\n') : [];

  const currentIsHtml = rawCurrentLines.some((l) => l.includes('<'));
  const fixIsHtml = fixKind === 'html';
  const currentTags = currentIsHtml ? collectTagsByName(rawCurrentLines) : new Map();
  const fixTags = fixIsHtml ? collectTagsByName(rawFixLines) : new Map();

  const currentLines = rawCurrentLines.map((line) => {
    const explicit = findSubstringRanges(line, finding.problemHighlights);
    const auto =
      currentIsHtml && fixIsHtml ? computeHtmlLineDiffRanges(line, fixTags, 'problem') : [];
    return sliceLineSpans(line, [...explicit, ...auto], 'del');
  });

  const fixLines = rawFixLines.map((line) => {
    const explicit = findSubstringRanges(line, finding.fixHighlights);
    const auto =
      currentIsHtml && fixIsHtml ? computeHtmlLineDiffRanges(line, currentTags, 'fix') : [];
    return sliceLineSpans(line, [...explicit, ...auto], 'add');
  });

  return {
    currentSource,
    currentLines,
    fixKind,
    fixLines,
  };
}
