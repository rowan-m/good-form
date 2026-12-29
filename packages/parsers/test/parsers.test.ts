import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  collectDomSnapshotFromDocument,
  detectInternalsLogKind,
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  DOM_SNAPSHOT_DEVTOOLS_SNIPPET,
  parseDomSnapshot,
  tryParseDomSnapshotJson,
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
const DOM_SNAPSHOT_SOURCE = 'dom-snapshot';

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
    expect(phoneField!.jsModifications).toHaveLength(1);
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

    expect(merged.metadata.sources).toEqual(['autofill-internals', 'password-manager-internals']);
    expect(merged.markers).toHaveLength(2);

    const correlatedLogin = merged.markers[0]!.forms.find((f) => f.formName === 'login-form');
    expect(correlatedLogin).toBeDefined();
    expect(correlatedLogin!.sources).toContain('autofill-internals');
    expect(correlatedLogin!.sources).toContain('password-manager-internals');
    const emailField = correlatedLogin!.fields.find((f) => f.name === 'email');
    expect(emailField?.autocompleteAttr).toBe('username email');
    expect(emailField?.overallType).toBe('EMAIL_ADDRESS');
    expect(emailField?.sources).toContain('autofill-internals');
    expect(emailField?.sources).toContain('password-manager-internals');
  });

  it('attributes LocalHeuristicDidNotFindEnoughFillableFields to the exact host form renderer id', () => {
    const session = parseInternalsHtmlNode(afHtml, {
      fileName: 'autofill-internals-sample.html',
    });
    const brokenMarker = session.markers[0]!;
    const unownedForm = brokenMarker.forms.find((f) => f.isSyntheticUnowned);
    const loginForm = brokenMarker.forms.find((f) => f.formName === 'login-form');

    expect(unownedForm).toBeDefined();
    expect(unownedForm!.abortReasons).toHaveLength(0);
    expect(loginForm).toBeDefined();
    expect(
      loginForm!.abortReasons.some(
        (a) => a.message === 'LocalHeuristicDidNotFindEnoughFillableFields',
      ),
    ).toBe(true);
  });

  it('parses raw HTML form snippets via parseInternalsHtml while rejecting non-form HTML', () => {
    const rawFormHtml = `<!doctype html><html><body>
      <form id="signup"><label>Email</label><input type="email" required /></form>
    </body></html>`;

    expect(detectInternalsLogKind(rawFormHtml, nodeHtmlParser)).toBeNull();

    const parsed = parseInternalsHtmlNode(rawFormHtml, { fileName: 'signup.html' });
    expect(parsed.metadata.sources).toEqual([DOM_SNAPSHOT_SOURCE]);
    expect(parsed.markers[0]!.forms).toHaveLength(1);
    expect(parsed.markers[0]!.forms[0]!.origin).toBe('signup.html');
    expect(parsed.markers[0]!.forms[0]!.fields[0]!.required).toBe(true);
    expect(parsed.markers[0]!.forms[0]!.fields[0]!.outerHtmlSnippet).toContain('<input');

    expect(() => parseInternalsHtmlNode('<html><body>hello</body></html>')).toThrow(
      /Unrecognised input format/,
    );
  });

  it('correlates a DOM snapshot into a multi-marker session without adding a stray marker 0', () => {
    const cardPageHtml = `<!doctype html><html><body>
      <form id="card-form" name="card-form">
        <label for="cc_name">Name on card</label><input id="cc_name" name="cc_name" autocomplete="cc-name" />
        <label for="cc_num">Card number</label><input id="cc_num" name="cc_num" autocomplete="cc-number" />
        <label for="cc_exp">Expiry</label><input id="cc_exp" name="cc_exp" autocomplete="cc-exp" />
        <label for="cc_csc">CVC</label><input id="cc_csc" name="cc_csc" autocomplete="cc-csc" />
        <label for="postalCode">Billing ZIP</label><input id="postalCode" name="postalCode" autocomplete="billing postal-code" />
      </form>
    </body></html>`;

    const domSnapshot = collectDomSnapshotFromDocument(nodeHtmlParser(cardPageHtml), {
      url: 'http://127.0.0.1:8080/',
    });
    const merged = parseInternalsSessionNode([
      { html: afHtml, fileName: 'autofill-internals-sample.html' },
      { html: JSON.stringify(domSnapshot), fileName: 'dom-snapshot.json' },
    ]);

    expect(merged.markers).toHaveLength(2);
    const cardForm = merged.markers[0]!.forms.find((f) => f.formName === 'card-form');
    expect(cardForm?.sources).toContain('autofill-internals');
    expect(cardForm?.sources).toContain(DOM_SNAPSHOT_SOURCE);
  });

  it('namespaces rawLogs across multiple DOM snapshots and keeps multi-page forms separate with selectors and line numbers', () => {
    const step1Html = `<!doctype html>
<html>
  <head><title>Step 1: Account</title></head>
  <body>
    <form id="checkout-form">
      <label>Email</label>
      <input id="acct-email" name="email" type="email" />
    </form>
  </body>
</html>`;
    const step2Html = `<!doctype html>
<html>
  <head><title>Step 2: Shipping</title></head>
  <body>
    <form id="checkout-form">
      <label for="ship-zip">Postal code</label>
      <input id="ship-zip" name="zip" type="text" autocomplete="postal-code" />
    </form>
  </body>
</html>`;

    const s1 = parsePageHtmlAsDomSnapshotNode(step1Html, {
      fileName: 'step1.html',
      url: 'https://shop.example/step1',
    });
    const s2 = parsePageHtmlAsDomSnapshotNode(step2Html, {
      fileName: 'step2.html',
      url: 'https://shop.example/step2',
    });

    // Selectors and 1-indexed line numbers on static HTML
    const step1FormSingle = s1.markers[0]!.forms[0]!;
    expect(step1FormSingle.fields[0]!.selector).toBe('form#checkout-form input#acct-email');
    expect(step1FormSingle.fields[0]!.line).toBe(7);
    expect(step1FormSingle.domLabels?.[0]?.line).toBe(6);
    expect(s2.markers[0]!.forms[0]!.fields[0]!.selector).toBe('form#checkout-form input#ship-zip');
    expect(s2.markers[0]!.forms[0]!.fields[0]!.line).toBe(7);

    const merged = parseInternalsSessionNode([
      {
        html: JSON.stringify(
          collectDomSnapshotFromDocument(nodeHtmlParser(step1Html), {
            url: 'https://shop.example/step1',
            rawHtml: step1Html,
          }),
        ),
        fileName: 'step1.json',
      },
      {
        html: JSON.stringify(
          collectDomSnapshotFromDocument(nodeHtmlParser(step2Html), {
            url: 'https://shop.example/step2',
            rawHtml: step2Html,
          }),
        ),
        fileName: 'step2.json',
      },
    ]);

    const forms = merged.markers[0]!.forms;
    expect(forms).toHaveLength(2);
    const f1 = forms.find((f) => f.pageUrl === 'https://shop.example/step1')!;
    const f2 = forms.find((f) => f.pageUrl === 'https://shop.example/step2')!;
    expect(f1.sourceFile).toBe('step1.json');
    expect(f1.pageTitle).toBe('Step 1: Account');
    expect(f2.sourceFile).toBe('step2.json');
    expect(f2.pageTitle).toBe('Step 2: Shipping');

    // Verify rawLogs are namespaced and never cross-contaminate across snapshots
    const rawLogMap = new Map(Object.entries(merged.rawLogs));
    const f1RawTexts = f1.fields[0]!.rawLogIds.map((id) => rawLogMap.get(id)?.text ?? '');
    const f2RawTexts = f2.fields[0]!.rawLogIds.map((id) => rawLogMap.get(id)?.text ?? '');
    expect(f1RawTexts.some((t) => t.includes('acct-email'))).toBe(true);
    expect(f1RawTexts.some((t) => t.includes('ship-zip'))).toBe(false);
    expect(f2RawTexts.some((t) => t.includes('ship-zip'))).toBe(true);
    expect(f2RawTexts.some((t) => t.includes('acct-email'))).toBe(false);

    // Zero-form SPA shell emits a clear warning
    const emptySpa = parsePageHtmlAsDomSnapshotNode(
      '<html><body><div id="root"></div></body></html>',
      {
        fileName: 'spa.html',
        url: 'https://spa.example/',
      },
    );
    expect(emptySpa.markers[0]!.forms).toHaveLength(0);
    expect(emptySpa.warnings.some((w) => w.includes('No forms or form controls were found'))).toBe(
      true,
    );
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
    expect(snapshot.forms).toHaveLength(1);
    const form = snapshot.forms[0]!;
    expect(form.fields).toHaveLength(2);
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
    expect(merged.markers[0]!.forms).toHaveLength(1);
    const mergedForm = merged.markers[0]!.forms[0]!;
    expect(mergedForm.fields).toHaveLength(2);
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
    expect(staticSession.markers[0]!.forms[0]!.fields).toHaveLength(2);
    expect(DOM_SNAPSHOT_COLLECTOR_SCRIPT).toContain('good-form-dom-snapshot');
  });

  it('executes the DevTools DOM snapshot snippet, copies JSON, logs confirmation, and returns the snapshot', () => {
    const html = `<!doctype html><html><head><title>Checkout</title></head><body>
      <form id="checkout">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" autocomplete="email" />
      </form>
    </body></html>`;
    const doc = nodeHtmlParser(html);
    let copiedPayload = '';
    const infoMessages: string[] = [];

    const returned = runInNewContext(DOM_SNAPSHOT_DEVTOOLS_SNIPPET, {
      document: doc,
      location: { href: 'http://127.0.0.1:4174/checkout', origin: 'http://127.0.0.1:4174' },
      copy: (text: string) => {
        copiedPayload = text;
      },
      console: {
        info: (msg: string) => {
          infoMessages.push(msg);
        },
      },
    }) as { format?: string; forms?: unknown[] };

    expect(returned).toBeDefined();
    expect(returned.format).toBe('good-form-dom-snapshot');
    expect(returned.forms).toHaveLength(1);
    expect(infoMessages).toHaveLength(1);
    expect(infoMessages[0]).toContain('Copied DOM snapshot (1 form(s), 1 field(s))');

    const parsed = tryParseDomSnapshotJson(copiedPayload);
    expect(parsed).not.toBeNull();
    expect(parsed?.forms[0]?.fields).toHaveLength(1);
  });

  it('emits tailored 0-form warnings for live JSON snapshots vs static HTML files', () => {
    const emptySnapshot = collectDomSnapshotFromDocument(
      nodeHtmlParser('<html><body><div id="root"></div></body></html>'),
      { url: 'https://spa.example/checkout' },
    );
    const jsonSession = parseDomSnapshot(emptySnapshot, 'dom-snapshot.json');
    expect(jsonSession.warnings).toHaveLength(1);
    expect(jsonSession.warnings[0]).toContain('live DOM snapshot');
    expect(jsonSession.warnings[0]).toContain('Shadow DOM');

    const staticSession = parseDomSnapshot(emptySnapshot, 'checkout.html');
    expect(staticSession.warnings).toHaveLength(1);
    expect(staticSession.warnings[0]).toContain('capture a live DOM snapshot from Chrome DevTools');
  });
});
