import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  collectDomSnapshotFromDocument,
  detectInternalsLogKind,
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  parseDomSnapshot,
} from '../src/index.js';
import {
  nodeHtmlParser,
  parseInternalsHtmlNode,
  parseInternalsSessionNode,
  parsePageHtmlAsDomSnapshotNode,
} from '../src/node.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const afHtml = readFileSync(join(__dirname, 'fixtures/autofill-internals-sample.html'), 'utf-8');
const pwmHtml = readFileSync(
  join(__dirname, 'fixtures/password-manager-internals-sample.html'),
  'utf-8',
);

describe('@good-form/parsers (Chrome 158 fixtures)', () => {
  it('auto-detects both Chrome internals HTML formats', () => {
    expect(detectInternalsLogKind(afHtml, nodeHtmlParser)).toBe('autofill-internals');
    expect(detectInternalsLogKind(pwmHtml, nodeHtmlParser)).toBe('password-manager-internals');
    expect(detectInternalsLogKind('<html><body>hello</body></html>', nodeHtmlParser)).toBeNull();
  });

  it('parses autofill-internals markers, unowned forms, card fill skips, and JS overwrites', () => {
    const session = parseInternalsHtmlNode(afHtml, {
      fileName: 'autofill-internals-sample.html',
    });

    expect(session.metadata.sources).toEqual(['autofill-internals']);
    expect(session.metadata.chromeVersion).toContain('158.');
    expect(session.markers.map((m) => m.label)).toEqual([
      '#1 Broken checkout and login',
      '#2 Fixed address and login',
    ]);

    const brokenMarker = session.markers[0]!;
    const unownedForm = brokenMarker.forms.find((f) => f.isSyntheticUnowned);
    expect(unownedForm).toBeDefined();
    expect(unownedForm!.formRendererId).toBe('0');
    expect(unownedForm!.fillEvents.length).toBeGreaterThanOrEqual(1);

    const phoneField = unownedForm!.fields.find((f) => f.name === 'phone');
    expect(phoneField).toBeDefined();
    expect(phoneField!.jsModifications.length).toBe(1);
    expect(phoneField!.jsModifications[0]!.oldStructure).toBe('0000000000');
    expect(phoneField!.jsModifications[0]!.newStructure).toBe('');

    const cardForm = brokenMarker.forms.find((f) => f.formName === 'card-form');
    expect(cardForm).toBeDefined();
    expect(cardForm!.fillEvents[0]?.fillingProduct).toBe('CreditCard');
    const zipField = cardForm!.fields.find((f) => f.name === 'postalCode');
    expect(zipField).toBeDefined();
    expect(zipField!.overallType).toBe('ADDRESS_HOME_ZIP');
    expect(zipField!.fillAttempts[0]?.status).toBe('skipped');
    expect(zipField!.fillAttempts[0]?.skipReason).toMatch(/Not part of filled section/i);

    const fixedMarker = session.markers[1]!;
    const addressForm = fixedMarker.forms.find((f) => f.formName === 'address-form');
    expect(addressForm).toBeDefined();
    expect(addressForm!.isSyntheticUnowned).toBe(false);
    expect(addressForm!.fields.every((f) => f.fillAttempts[0]?.status === 'filled')).toBe(true);
  });

  it('parses password-manager-internals forms, literal autocomplete tokens, and parse output', () => {
    const session = parseInternalsHtmlNode(pwmHtml, {
      fileName: 'password-manager-internals-sample.html',
    });

    expect(session.metadata.sources).toEqual(['password-manager-internals']);
    expect(session.markers.map((m) => m.label)).toEqual([
      '#1 Broken checkout and login',
      '#2 Fixed address and login',
    ]);

    const brokenLogin = session.markers[0]!.forms.find((f) => f.formName === 'login-form');
    expect(brokenLogin).toBeDefined();
    const emailField = brokenLogin!.fields.find((f) => f.name === 'email');
    expect(emailField?.autocompleteAttr).toBe('username_email');
    const textPass = brokenLogin!.fields.find((f) => f.name === 'password');
    expect(textPass?.inputType).toBe('text');
    expect(textPass?.autocompleteAttr).toBe('new-password');
    expect(brokenLogin!.pmParsingOutput?.usernameElement).toBe('backup_user');
    expect(brokenLogin!.pmParsingOutput?.passwordElement).toBe('password2');

    const cleanLogin = session.markers[1]!.forms.find((f) => f.formName === 'clean-login');
    expect(cleanLogin).toBeDefined();
    expect(cleanLogin!.pmParsingOutput?.usernameElement).toBe('email');
    expect(cleanLogin!.pmParsingOutput?.passwordElement).toBe('password');
  });

  it('correlates dual autofill + password-manager logs from the same session', () => {
    const merged = parseInternalsSessionNode([
      { html: afHtml, fileName: 'autofill-internals-sample.html' },
      { html: pwmHtml, fileName: 'password-manager-internals-sample.html' },
    ]);

    expect(merged.metadata.sources).toEqual([
      'autofill-internals',
      'password-manager-internals',
    ]);
    expect(merged.markers.length).toBe(2);

    const correlatedLogin = merged.markers[0]!.forms.find((f) => f.formName === 'login-form');
    expect(correlatedLogin).toBeDefined();
    expect(correlatedLogin!.sources).toContain('autofill-internals');
    expect(correlatedLogin!.sources).toContain('password-manager-internals');
    const emailField = correlatedLogin!.fields.find((f) => f.name === 'email');
    expect(emailField?.autocompleteAttr).toBe('username_email');
    expect(emailField?.overallType).toBe('EMAIL_ADDRESS');
    expect(emailField?.sources).toContain('autofill-internals');
    expect(emailField?.sources).toContain('password-manager-internals');
  });

  it('collects and correlates DOM snapshots including unlinked labels, button-group headings, and id-only fields', () => {
    const pageHtml = `<!doctype html><html><head><title>Demo</title></head><body>
      <form id="apply-form">
        <div>
          <label>Full Name *</label>
          <input type="text" placeholder="Jane Doe" />
        </div>
        <div>
          <label for="modal-email">Work Email</label>
          <input id="modal-email" type="email" />
        </div>
        <div>
          <label>Plan Tier</label>
          <div>
            <button type="button">Basic</button>
            <button type="button">Pro</button>
          </div>
        </div>
      </form>
    </body></html>`;

    const snapshot = collectDomSnapshotFromDocument(nodeHtmlParser(pageHtml), {
      url: 'http://127.0.0.1:4199/apply',
    });
    expect(snapshot.format).toBe('good-form-dom-snapshot');
    expect(snapshot.forms.length).toBe(1);
    const form = snapshot.forms[0]!;
    expect(form.fields.length).toBe(2);
    expect(form.fields[0]!.hasIdAttr).toBe(false);
    expect(form.fields[0]!.hasNameAttr).toBe(false);
    expect(form.fields[0]!.nearbyLabelText).toBe('Full Name *');
    expect(form.fields[1]!.hasIdAttr).toBe(true);
    expect(form.fields[1]!.hasNameAttr).toBe(false);
    expect(form.fields[1]!.linkedLabelTexts).toEqual(['Work Email']);
    expect(form.labels[0]!.nearbyFieldIndex).toBe(0);
    expect(form.labels[2]!.looksLikeGroupHeading).toBe(true);

    const jsonStr = JSON.stringify(snapshot);
    expect(detectInternalsLogKind(jsonStr, nodeHtmlParser)).toBe('dom-snapshot');

    const domSession = parseDomSnapshot(snapshot, 'apply-dom.json');
    expect(domSession.metadata.sources).toEqual(['dom-snapshot']);

    // Correlate DOM snapshot with an autofill-internals export from the same origin
    const internalsHtml = `<html><body><div id="log-entries">
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>999 - 1</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 11, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 12, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Name:</td><td></td></tr>
            <tr><td>Label:</td><td>Full Name *</td></tr>
            <tr><td>Type:</td><td>NAME_FULL (regex heuristic: NAME_FULL)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
          <tr><td>Field 1:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 13, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Name:</td><td>modal-email</td></tr>
            <tr><td>Label:</td><td>Work Email</td></tr>
            <tr><td>Type:</td><td>EMAIL_ADDRESS (regex heuristic: EMAIL_ADDRESS)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
    </div></body></html>`;

    const merged = parseInternalsSessionNode([
      { html: internalsHtml, fileName: 'autofill.html' },
      { html: jsonStr, fileName: 'apply-dom.json' },
    ]);
    expect(merged.metadata.sources).toEqual(['autofill-internals', 'dom-snapshot']);
    expect(merged.markers[0]!.forms.length).toBe(1);
    const mergedForm = merged.markers[0]!.forms[0]!;
    expect(mergedForm.fields.length).toBe(2);
    expect(mergedForm.fields[0]!.overallType).toBe('NAME_FULL');
    expect(mergedForm.fields[0]!.hasDomId).toBe(false);
    expect(mergedForm.fields[1]!.overallType).toBe('EMAIL_ADDRESS');
    expect(mergedForm.fields[1]!.hasDomId).toBe(true);
    expect(mergedForm.fields[1]!.hasDomName).toBe(false);
    expect(mergedForm.domLabels?.length).toBe(3);

    // Static page helper and collector script smoke check
    const staticSession = parsePageHtmlAsDomSnapshotNode(pageHtml, {
      fileName: 'apply.html',
      url: 'http://127.0.0.1:4199/apply',
    });
    expect(staticSession.markers[0]!.forms[0]!.fields.length).toBe(2);
    expect(DOM_SNAPSHOT_COLLECTOR_SCRIPT).toContain('good-form-dom-snapshot');
  });
});
