import type { LogSourceKind } from './types.js';

export function detectLogSource(doc: Document): LogSourceKind | null {
  const title = (doc.title || doc.querySelector('#h1-title')?.textContent || '')
    .trim()
    .toLowerCase();

  if (title.includes('autofill internals')) {
    return 'autofill-internals';
  }
  if (title.includes('password manager internals')) {
    return 'password-manager-internals';
  }

  // Fallback to DOM structure fingerprints if the <title> was stripped or pasted partially.
  if (doc.querySelector('#log-entries .log-entry[scope], .log-entry[scope]')) {
    return 'autofill-internals';
  }
  if (doc.querySelector('#log-entries .preserve-white-space, .preserve-white-space')) {
    return 'password-manager-internals';
  }

  const text = doc.body?.textContent ?? '';
  if (text.includes('Parsed forms:') || text.includes('Sending data to fill to renderer:')) {
    return 'autofill-internals';
  }
  if (
    text.includes('PasswordAutofillAgent::SendPasswordForms') ||
    text.includes('Form parsing input:') ||
    text.includes('Form is a password form:')
  ) {
    return 'password-manager-internals';
  }

  return null;
}

export function extractVersionInfo(doc: Document): {
  chromeVersion?: string;
  revision?: string;
  userAgent?: string;
  appLocale?: string;
} {
  const result: {
    chromeVersion?: string;
    revision?: string;
    userAgent?: string;
    appLocale?: string;
  } = {};

  const rows = doc.querySelectorAll('#version-info tr');
  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 2) continue;
    const label = (cells[0]?.textContent ?? '').trim().toLowerCase().replace(/:$/, '');
    const value = (cells[1]?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!value) continue;
    if (label === 'version') result.chromeVersion = value;
    else if (label === 'revision') result.revision = value;
    else if (label === 'user agent') result.userAgent = value;
    else if (label === 'app locale') result.appLocale = value;
  }

  return result;
}
