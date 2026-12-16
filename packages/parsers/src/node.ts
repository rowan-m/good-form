import { parseHTML } from 'linkedom';
import {
  parseInternalsHtml,
  parseInternalsSession,
  parsePageHtmlAsDomSnapshot,
  type CollectDomSnapshotOptions,
} from './index.js';
import type {
  HtmlDocumentParser,
  ParseOptions,
  RawLogFileInput,
  SessionModel,
} from './types.js';

export const nodeHtmlParser: HtmlDocumentParser = (html: string): Document => {
  return parseHTML(html).document as unknown as Document;
};

export function parseInternalsHtmlNode(
  html: string,
  options: Omit<ParseOptions, 'parseHtml'> = {},
): SessionModel {
  return parseInternalsHtml(html, { ...options, parseHtml: nodeHtmlParser });
}

export function parsePageHtmlAsDomSnapshotNode(
  html: string,
  options: Omit<ParseOptions, 'parseHtml'> & CollectDomSnapshotOptions = {},
): SessionModel {
  return parsePageHtmlAsDomSnapshot(html, { ...options, parseHtml: nodeHtmlParser });
}

export function parseInternalsSessionNode(
  files: RawLogFileInput[],
): SessionModel {
  return parseInternalsSession(files, nodeHtmlParser);
}
