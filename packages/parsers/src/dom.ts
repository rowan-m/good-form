import type { HtmlDocumentParser } from './types.js';

export const defaultBrowserHtmlParser: HtmlDocumentParser = (html: string): Document => {
  if (typeof DOMParser === 'undefined') {
    throw new Error(
      'DOMParser is not available in this runtime. Pass a custom `parseHtml` adapter or import from `@good-form/parsers/node`.',
    );
  }
  return new DOMParser().parseFromString(html, 'text/html');
};

export function parseDocument(html: string, customParser?: HtmlDocumentParser): Document {
  return (customParser ?? defaultBrowserHtmlParser)(html);
}

/**
 * Extract clean text from an Element while turning <br> and block boundaries into newlines.
 */
export function cleanText(el: Element | null | undefined): string {
  if (!el) return '';
  const chunks: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      chunks.push(node.nodeValue ?? '');
      return;
    }
    if (node.nodeType !== 1) return;
    const elem = node as Element;
    const tag = elem.tagName.toLowerCase();
    if (tag === 'br') {
      chunks.push('\n');
      return;
    }
    const isBlock = tag === 'div' || tag === 'p' || tag === 'tr' || tag === 'hr' || tag === 'li';
    if (isBlock && chunks.length > 0 && !chunks[chunks.length - 1]?.endsWith('\n')) {
      chunks.push('\n');
    }
    for (const child of Array.from(elem.childNodes)) {
      walk(child);
    }
    if (tag === 'td' || tag === 'th') {
      chunks.push('\t');
    } else if (isBlock && !chunks[chunks.length - 1]?.endsWith('\n')) {
      chunks.push('\n');
    }
  };
  walk(el);
  return chunks
    .join('')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      let end = line.length;
      while (end > 0 && line[end - 1] === '\t') end -= 1;
      return line.slice(0, end);
    })
    .join('\n')
    .trim();
}

/**
 * Strip the `<sig> - <sig % 1021>` display suffix Chrome prints in internals logs.
 */
export function normalizeSignature(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(/^(\d+)/);
  return match?.[1] ?? trimmed;
}

export function extractOrigin(urlOrHost: string | undefined): string {
  if (!urlOrHost) return 'unknown';
  const parenMatch = urlOrHost.match(/\((https?:\/\/[^)\s]+)\)/i);
  const candidate = (parenMatch?.[1] ?? urlOrHost).trim();
  if (!candidate || candidate === 'Invalid URL') return 'unknown';
  try {
    const parsed = new URL(candidate);
    if (parsed.origin && parsed.origin !== 'null') {
      return parsed.origin;
    }
    if (parsed.protocol === 'file:') {
      return candidate.replace(/^file:\/\//, '') || 'local HTML';
    }
    return candidate;
  } catch {
    let end = candidate.length;
    while (end > 0 && candidate[end - 1] === '/') end -= 1;
    return candidate.slice(0, end);
  }
}
