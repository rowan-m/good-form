import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseInternalsSessionNode, parsePageHtmlAsDomSnapshotNode } from '@good-form/parsers/node';
import {
  buildFieldDisplaySummaries,
  buildFindingDiffSpans,
  diagnoseSession,
  diffMarkers,
  filterDiagnosis,
  formatDiagnosisMarkdown,
  validateAutocompleteValue,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(__dirname, '../../parsers/test/fixtures');
const afHtml = readFileSync(join(fixtureDir, 'autofill-internals-sample.html'), 'utf-8');
const pwmHtml = readFileSync(join(fixtureDir, 'password-manager-internals-sample.html'), 'utf-8');

describe('@good-form/diagnostics (Chrome 158 dual-log fixtures)', () => {
  it('validates WHATWG autocomplete values including GPM underscore encoding', () => {
    expect(validateAutocompleteValue('given-name').status).toBe('valid');
    expect(validateAutocompleteValue('shipping_postal-code').status).toBe('valid');
    expect(validateAutocompleteValue('username_webauthn').fieldToken).toBe('username');
    expect(validateAutocompleteValue('username_email').status).toBe('invalid');
    expect(validateAutocompleteValue('off').status).toBe('off');
    expect(validateAutocompleteValue('nope').status).toBe('garbage');
  });

  it('flags all expected failures on Marker #1 and produces zero errors/warnings on clean Marker #2 forms', () => {
    const session = parseInternalsSessionNode([
      { html: afHtml, fileName: 'autofill-internals-sample.html' },
      { html: pwmHtml, fileName: 'password-manager-internals-sample.html' },
    ]);

    const diagnosis = diagnoseSession(session);
    expect(diagnosis.markers).toHaveLength(2);

    const brokenMarker = diagnosis.markers[0]!;
    const brokenRuleIds = new Set(
      brokenMarker.forms.flatMap((f) => f.findings.map((d) => d.ruleId)),
    );

    expect(brokenRuleIds.has('unowned-synthetic-form')).toBe(true);
    expect(brokenRuleIds.has('js-clobbered-autofill')).toBe(true);
    expect(brokenRuleIds.has('field-skipped-on-fill')).toBe(true);
    expect(brokenRuleIds.has('missing-or-unrecognised-autocomplete')).toBe(true);
    expect(brokenRuleIds.has('gpm-autocomplete-invariants-broken')).toBe(true);

    // Check JS clear finding specifically (JS fix snippet + plain-English scrubbed value shape)
    const jsFinding = brokenMarker.forms
      .flatMap((f) => f.findings)
      .find((d) => d.ruleId === 'js-clobbered-autofill');
    expect(jsFinding?.severity).toBe('error');
    expect(jsFinding?.owner).toBe('site');
    expect(jsFinding?.explanation).toContain('10 digits (values scrubbed for privacy)');
    expect(jsFinding?.fixSnippet).toContain("addEventListener('input'");

    // Check unowned form is NOT falsely attributed an aborted-form-parsing error
    const unownedDiag = brokenMarker.forms.find((f) => f.form.isSyntheticUnowned)!;
    expect(unownedDiag.findings.some((f) => f.ruleId === 'aborted-form-parsing')).toBe(false);
    expect(unownedDiag.stages.find((s) => s.key === 'parsed')?.detail).not.toBe('Parsing aborted');

    // Check Password Manager broken autocomplete is NOT marked green (htmlHintOk: false)
    const loginDiag = brokenMarker.forms.find((f) => f.form.formName === 'login-form')!;
    const loginSummaries = buildFieldDisplaySummaries(loginDiag);
    const brokenPwRow = loginSummaries.find((r) => r.field.name === 'password')!;
    expect(brokenPwRow.htmlHintLabel).toBe('autocomplete="new-password"');
    expect(brokenPwRow.htmlHintOk).toBe(false);
    const backupRow = loginSummaries.find((r) => r.field.name === 'backup_user')!;
    expect(backupRow.chromeGuessLabel).toContain('Passwords: username');

    // Check card-form billing ZIP skip is info browser behaviour with layout snippet
    const zipFinding = brokenMarker.forms
      .flatMap((f) => f.findings)
      .find((d) => d.ruleId === 'field-skipped-on-fill');
    expect(zipFinding?.owner).toBe('browser');
    expect(zipFinding?.severity).toBe('info');
    expect(zipFinding?.fixSnippet).toContain('<fieldset>');

    // Plain-English Chrome guess labels in field display summaries
    const unownedSummaries = buildFieldDisplaySummaries(unownedDiag);
    const phoneSummary = unownedSummaries.find((r) => r.field.name === 'phone')!;
    expect(phoneSummary.chromeGuessLabel).toBe('Phone number (local)');
    expect(phoneSummary.chromeGuessRaw).toBe('PHONE_HOME_CITY_AND_NUMBER');

    // Marker #2: Fixed address-form and clean-login should have zero errors or warnings!
    const fixedMarker = diagnosis.markers[1]!;
    const cleanAddress = fixedMarker.forms.find((f) => f.form.formName === 'address-form');
    expect(cleanAddress).toBeDefined();
    expect(cleanAddress!.counts.error).toBe(0);
    expect(cleanAddress!.counts.warning).toBe(0);

    const cleanLogin = fixedMarker.forms.find((f) => f.form.formName === 'clean-login');
    expect(cleanLogin).toBeDefined();
    expect(cleanLogin!.counts.error).toBe(0);
    expect(cleanLogin!.counts.warning).toBe(0);
    const cleanPwRow = buildFieldDisplaySummaries(cleanLogin!).find(
      (r) => r.field.name === 'password',
    )!;
    expect(cleanPwRow.htmlHintOk).toBe(true);
  });

  it('computes a before/after marker diff and formats clean Markdown', () => {
    const session = parseInternalsSessionNode([
      { html: afHtml, fileName: 'autofill-internals-sample.html' },
      { html: pwmHtml, fileName: 'password-manager-internals-sample.html' },
    ]);
    const diagnosis = diagnoseSession(session);
    const diff = diffMarkers(diagnosis.markers[0]!, diagnosis.markers[1]!);

    expect(diff.resolved.length).toBeGreaterThanOrEqual(4);
    expect(diff.added).toHaveLength(0);
    expect(diff.fieldTransitions.some((t) => t.fieldName === 'phone' && t.improved)).toBe(true);

    const md = formatDiagnosisMarkdown(diagnosis, { diff });
    expect(md).toContain('# Chrome Autofill Diagnostic Summary');
    expect(md).toContain('## Comparison:');
    expect(md).toContain('[Resolved]');
  });

  it('handles double-nested Submission tables and separates valid OTP from CVC misfires', () => {
    const html = `<html><body><div id="log-entries">
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>111 - 1</td></tr>
          <tr><td>Form name:</td><td>otp-good</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 10, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 11, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
            <tr><td>Name:</td><td>otp</td></tr>
            <tr><td>Label:</td><td>Verification code</td></tr>
            <tr><td>Autocomplete attribute:</td><td>one-time-code</td></tr>
            <tr><td>Type:</td><td>ONE_TIME_CODE (regex heuristic: CREDIT_CARD_STANDALONE_VERIFICATION_CODE, html: HTML_TYPE_ONE_TIME_CODE)</td></tr>
            <tr><td>Is visible:</td><td>No (invisible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
      <div class="log-entry" scope="Submission"><div class="log-message" message="FormSubmissionDetected">Form submission detected:
        <div class="form"><table>
          <tr><td>Form name:</td><td>otp-good</td></tr>
          <tr><td>Renderer id:</td><td>10</td></tr>
          <tr><td>Host frame:</td><td>AAAA (http://127.0.0.1:4174)</td></tr>
          <tr><td>Field 0:</td><td><table><table>
            <tr><td>Name:</td><td>otp</td></tr>
            <tr><td>Identifiers:</td><td>renderer id: 11, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
          </table></table></td></tr>
        </table></div>
      </div></div>
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>222 - 2</td></tr>
          <tr><td>Form name:</td><td>otp-broken</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 20, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 21, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
            <tr><td>Name:</td><td>security_code</td></tr>
            <tr><td>Label:</td><td>Security code</td></tr>
            <tr><td>Type:</td><td>CREDIT_CARD_STANDALONE_VERIFICATION_CODE (regex heuristic: CREDIT_CARD_STANDALONE_VERIFICATION_CODE)</td></tr>
            <tr><td>Is visible:</td><td>No (invisible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
    </div></body></html>`;

    const session = parseInternalsSessionNode([{ html, fileName: 'otp.html' }]);
    const diagnosis = diagnoseSession(session);
    const forms = diagnosis.markers[0]!.forms;

    const goodOtp = forms.find((f) => f.form.formName === 'otp-good')!;
    expect(goodOtp.form.fields).toHaveLength(1);
    expect(goodOtp.counts.error).toBe(0);
    expect(goodOtp.counts.warning).toBe(0);
    expect(goodOtp.isBackgroundNoise).toBe(false);

    const brokenOtp = forms.find((f) => f.form.formName === 'otp-broken')!;
    expect(brokenOtp.findings.some((f) => f.ruleId === 'heuristic-misfire')).toBe(true);
  });

  it('flags missing id/name, colliding signatures, and unstable generated ids without flagging noise', () => {
    const html = `<html><body><div id="log-entries">
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>999 - 1</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 11, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 12, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Signature:</td><td>1318412689 - 494</td></tr>
            <tr><td>Name:</td><td></td></tr>
            <tr><td>Label:</td><td>Full Name *</td></tr>
            <tr><td>Type:</td><td>NAME_FULL (regex heuristic: NAME_FULL, server: [NO_SERVER_DATA])</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
          <tr><td>Field 1:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 13, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Signature:</td><td>4203909268 - 986</td></tr>
            <tr><td>Name:</td><td></td></tr>
            <tr><td>Label:</td><td>Program of Interest</td></tr>
            <tr><td>Type:</td><td>UNKNOWN_TYPE (regex heuristic: UNKNOWN_TYPE, server: [NO_SERVER_DATA])</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
          <tr><td>Field 2:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 14, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Signature:</td><td>4203909268 - 986</td></tr>
            <tr><td>Name:</td><td></td></tr>
            <tr><td>Label:</td><td>Preferred Intake</td></tr>
            <tr><td>Type:</td><td>UNKNOWN_TYPE (regex heuristic: UNKNOWN_TYPE, server: [NO_SERVER_DATA])</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
          <tr><td>Field 3:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 15, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Signature:</td><td>7777777 - 123</td></tr>
            <tr><td>Name:</td><td>:r1:</td></tr>
            <tr><td>Label:</td><td>Email Address</td></tr>
            <tr><td>Type:</td><td>EMAIL_ADDRESS (regex heuristic: EMAIL_ADDRESS, server: [NO_SERVER_DATA])</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
        </table></div>
        <div class="form"><table>
          <tr><td>Form signature:</td><td>888 - 1</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 0, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 22, host frame: AAAA (http://127.0.0.1:4199)</td></tr>
            <tr><td>Signature:</td><td>55555 - 1</td></tr>
            <tr><td>Name:</td><td></td></tr>
            <tr><td>Label:</td><td>Search</td></tr>
            <tr><td>Type:</td><td>UNKNOWN_TYPE (regex heuristic: UNKNOWN_TYPE)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
    </div></body></html>`;

    const session = parseInternalsSessionNode([{ html, fileName: 'unnamed.html' }]);
    const diagnosis = diagnoseSession(session);
    const forms = diagnosis.markers[0]!.forms;

    const realForm = forms.find((f) => f.form.formRendererId === '11')!;
    const missingNameFindings = realForm.findings.filter(
      (f) => f.ruleId === 'missing-field-name-or-id',
    );
    expect(missingNameFindings).toHaveLength(3);
    expect(missingNameFindings[0]!.fixSnippet).toContain('name="name"');
    expect(missingNameFindings[1]!.fixSnippet).toContain('name="program-of-interest"');

    const dupFindings = realForm.findings.filter((f) => f.ruleId === 'duplicate-field-signature');
    expect(dupFindings).toHaveLength(1);
    expect(dupFindings[0]!.title).toContain('4203909268');

    const unstableFindings = realForm.findings.filter(
      (f) => f.ruleId === 'unstable-field-identifier',
    );
    expect(unstableFindings).toHaveLength(1);
    expect(unstableFindings[0]!.title).toContain(':r1:');
    expect(unstableFindings[0]!.fixSnippet).toContain('name="email"');

    // Autocomplete fix snippet should derive semantic name instead of placeholder "field"
    const acFinding = realForm.findings.find(
      (f) => f.ruleId === 'missing-or-unrecognised-autocomplete' && f.fieldLabel === 'Full Name *',
    );
    expect(acFinding?.fixSnippet).toBe('<input name="name" autocomplete="name">');

    // Pure background noise unowned search box stays background noise with zero warnings
    const noiseForm = forms.find((f) => f.form.isSyntheticUnowned)!;
    expect(noiseForm.isBackgroundNoise).toBe(true);
    expect(noiseForm.counts.warning).toBe(0);
  });

  it('catches all DOM and DevTools FormIssues on broken-labels-and-ids.html with zero false positives on good samples', () => {
    const samplesDir = join(__dirname, '../../../samples');
    const goodSamples = [
      'address-good.html',
      'payment-good.html',
      'sign-in-good.html',
      'sign-up-good.html',
      'otp-good.html',
    ];
    for (const file of goodSamples) {
      const html = readFileSync(join(samplesDir, file), 'utf-8');
      const session = parsePageHtmlAsDomSnapshotNode(html, {
        fileName: file,
        url: `http://127.0.0.1:4174/${file}`,
      });
      const diag = diagnoseSession(session);
      expect(diag.totalFindings.error, `${file} errors`).toBe(0);
      expect(diag.totalFindings.warning, `${file} warnings`).toBe(0);
    }

    const brokenHtml = readFileSync(join(samplesDir, 'broken-labels-and-ids.html'), 'utf-8');
    const brokenSession = parsePageHtmlAsDomSnapshotNode(brokenHtml, {
      fileName: 'broken-labels-and-ids.html',
      url: 'http://127.0.0.1:4174/broken-labels-and-ids.html',
      devtoolsIssues: [
        { errorType: 'FormLabelHasNeitherForNorNestedInputError', labelText: 'Full Name *' },
        {
          errorType: 'FormAriaLabelledByToNonExistingIdError',
          violatingNodeAttribute: 'aria-labelledby',
        },
        { errorType: 'FormCustomFutureBrowserIssue', detail: 'Synthetic unmapped browser issue' },
      ],
    });
    const brokenDiag = diagnoseSession(brokenSession);
    const form = brokenDiag.markers[0]!.forms[0]!;
    const ruleIds = new Set(form.findings.map((f) => f.ruleId));

    expect(ruleIds.has('unlinked-label')).toBe(true);
    expect(ruleIds.has('missing-field-name-or-id')).toBe(true);
    expect(ruleIds.has('missing-field-name')).toBe(true);
    expect(ruleIds.has('unstable-field-identifier')).toBe(true);
    expect(ruleIds.has('duplicate-field-id')).toBe(true);
    expect(ruleIds.has('unlabelled-field')).toBe(true);
    expect(ruleIds.has('missing-or-unrecognised-autocomplete')).toBe(true);
    // Covered DevTools issue is deduplicated; unmapped one still surfaces
    const dtFindings = form.findings.filter((f) => f.ruleId === 'devtools-form-issue');
    expect(dtFindings).toHaveLength(1);
    expect(dtFindings[0]!.title).toContain('FormCustomFutureBrowserIssue');

    // <label> over custom <button> group recommends <fieldset><legend>, not for=""
    const groupHeadingFinding = form.findings.find(
      (f) => f.ruleId === 'unlinked-label' && f.title.includes('Preferred contact method'),
    );
    expect(groupHeadingFinding?.fixSnippet).toContain('<fieldset>');

    // <label for="phone_number"> matching name instead of id is called out specifically
    const forNameFinding = form.findings.find(
      (f) => f.ruleId === 'unlinked-label' && f.title.includes('matches a name attribute'),
    );
    expect(forNameFinding).toBeDefined();

    // Well-intended wrong autocomplete="phone" recommends "tel"
    const wrongPhoneAc = form.findings.find(
      (f) =>
        f.ruleId === 'missing-or-unrecognised-autocomplete' &&
        f.title.includes('autocomplete="phone"'),
    );
    expect(wrongPhoneAc?.fixSnippet).toContain('autocomplete="tel"');

    // Empty autocomplete="" is flagged as an error and keeps label linkage intact when fixing :r0:
    const emptyAc = form.findings.find(
      (f) =>
        f.ruleId === 'missing-or-unrecognised-autocomplete' && f.title.includes('autocomplete=""'),
    );
    expect(emptyAc?.severity).toBe('error');
    expect(emptyAc?.fixSnippet).toContain('<label for="postal-code">Postal code</label>');
    expect(emptyAc?.fixSnippet).toContain('id="postal-code"');

    // Unlabelled country field does NOT reuse duplicate id="dup-field"
    const countryUnlabelled = form.findings.find(
      (f) => f.ruleId === 'unlabelled-field' && f.fieldLabel === 'country',
    );
    expect(countryUnlabelled?.fixSnippet).not.toContain('dup-field');
    expect(countryUnlabelled?.fixSnippet).toContain('<label for="country">Country</label>');
    expect(countryUnlabelled?.fixSnippet).toContain('id="country"');
    expect(countryUnlabelled?.matchedHtml).toContain('id="dup-field"');

    // Unlinked adjacent label on unnamed control avoids repeating label text twice
    const fullNameUnlinked = form.findings.find(
      (f) => f.ruleId === 'unlinked-label' && f.title.includes('Full Name *'),
    );
    expect(fullNameUnlinked?.title).toContain('is not linked to the adjacent <input type="text">');
    expect(fullNameUnlinked?.matchedHtml).toContain('<label>Full Name *</label>');

    // DOM-only missing-field-name does not claim Chrome copied id
    const missingNameEmail = form.findings.find((f) => f.ruleId === 'missing-field-name');
    expect(missingNameEmail?.explanation).not.toContain('Chrome copied');
    expect(missingNameEmail?.fixSnippet).toContain('id="contact-email"');
    expect(missingNameEmail?.fixSnippet).toContain('required');

    // DOM-only stages & field summary clearly indicate Chrome log is needed
    expect(form.stages.find((s) => s.key === 'filled')?.detail).toBe('Needs Chrome log');
    expect(form.stages.find((s) => s.key === 'postFillJs')?.detail).toBe('Needs Chrome log');
    expect(form.stages.find((s) => s.key === 'saved')?.detail).toBe('Needs Chrome log');
    const domFieldSummaries = buildFieldDisplaySummaries(form);
    expect(domFieldSummaries[0]?.chromeGuessLabel).toBe('DOM only (no Chrome log)');
    expect(domFieldSummaries[0]?.fillOutcomeLabel).toBe('Needs Chrome log');

    // Markdown marks id-only field cleanly
    const md = formatDiagnosisMarkdown(brokenDiag);
    expect(md).toContain('(id only, no name)');
    expect(md).toContain('(no id/name)');
  });

  it('attributes aborted-form-parsing only to the matching 2-field form and never to sibling forms', () => {
    const html = `<html><body><div id="log-entries">
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>1111 - 1</td></tr>
          <tr><td>Form name:</td><td>short-address</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 25, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 26, host frame: AAAA (http://127.0.0.1:4174), host form renderer id: 25</td></tr>
            <tr><td>Name:</td><td>street</td></tr>
            <tr><td>Label:</td><td>Street address</td></tr>
            <tr><td>Type:</td><td>UNKNOWN_TYPE (regex heuristic: UNKNOWN_TYPE)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
          <tr><td>Field 1:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 27, host frame: AAAA (http://127.0.0.1:4174), host form renderer id: 25</td></tr>
            <tr><td>Name:</td><td>city</td></tr>
            <tr><td>Label:</td><td>City</td></tr>
            <tr><td>Type:</td><td>UNKNOWN_TYPE (regex heuristic: UNKNOWN_TYPE)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
      <div class="log-entry" scope="Parsing"><div class="log-message" message="ParsedForms">Parsed forms:
        <div class="form"><table>
          <tr><td>Form signature:</td><td>2222 - 2</td></tr>
          <tr><td>Identifiers:</td><td>renderer id: 0, host frame: AAAA (http://127.0.0.1:4174)</td></tr>
          <tr><td>Field 0:</td><td><table>
            <tr><td>Identifiers:</td><td>renderer id: 30, host frame: AAAA (http://127.0.0.1:4174), host form renderer id: 0</td></tr>
            <tr><td>Name:</td><td>full_name</td></tr>
            <tr><td>Label:</td><td>Full name</td></tr>
            <tr><td>Type:</td><td>NAME_FULL (regex heuristic: NAME_FULL)</td></tr>
            <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
          </table></td></tr>
        </table></div>
      </div></div>
      <div class="log-entry" scope="Parsing"><div class="log-message" message="LocalHeuristicDidNotFindEnoughFillableFields">
        Local heuristics did not find enough fillable fields.
        <table class="form">
          <tr><td>Field:</td><td><table>
            <tr><td>Name:</td><td>street</td></tr>
            <tr><td>Identifiers:</td><td>renderer id: 26, host frame: AAAA (http://127.0.0.1:4174), host form renderer id: 25</td></tr>
            <tr><td>Origin:</td><td>http://127.0.0.1:4174</td></tr>
            <tr><td>Form control type:</td><td>text</td></tr>
          </table></td></tr>
          <tr><td>Field:</td><td><table>
            <tr><td>Name:</td><td>city</td></tr>
            <tr><td>Identifiers:</td><td>renderer id: 27, host frame: AAAA (http://127.0.0.1:4174), host form renderer id: 25</td></tr>
            <tr><td>Origin:</td><td>http://127.0.0.1:4174</td></tr>
            <tr><td>Form control type:</td><td>text</td></tr>
          </table></td></tr>
        </table>
      </div></div>
    </div></body></html>`;

    const session = parseInternalsSessionNode([{ html, fileName: 'short.html' }]);
    const diag = diagnoseSession(session);
    const shortForm = diag.markers[0]!.forms.find((f) => f.form.formName === 'short-address')!;
    const unownedForm = diag.markers[0]!.forms.find((f) => f.form.isSyntheticUnowned)!;

    expect(shortForm.findings.some((f) => f.ruleId === 'aborted-form-parsing')).toBe(true);
    expect(unownedForm.findings.some((f) => f.ruleId === 'aborted-form-parsing')).toBe(false);
  });

  it('catches Password Manager rules without type="password", preserves valid new-password on unlabelled confirm fields, and emits agent metadata', () => {
    const signupHtml = `<!doctype html>
<html>
  <head><title>Create account</title></head>
  <body>
    <form method="post" action="/register">
      <label for="su-email">Email</label>
      <input id="su-email" name="email" type="email" />
      <label for="su-pass">Password</label>
      <input id="su-pass" name="password" type="text" autocomplete="new-password" />
      <input id="su-confirm" name="confirm_password" type="password" autocomplete="new-password" placeholder="Confirm password" />
    </form>
  </body>
</html>`;

    const session = parsePageHtmlAsDomSnapshotNode(signupHtml, {
      fileName: 'signup.html',
      url: 'https://shop.example/signup',
    });
    const diag = diagnoseSession(session);
    const form = diag.markers[0]!.forms[0]!;

    // Unnamed form gets clean human display name (never internal m0-dom-0)
    expect(form.displayName).toBe('Sign-in / password form');
    expect(form.pageLabel).toBe('https://shop.example/signup');

    // Password rule triggers even when the password input mistakenly uses type="text"
    const pmFinding = form.findings.find((f) => f.ruleId === 'gpm-autocomplete-invariants-broken');
    expect(pmFinding).toBeDefined();
    expect(pmFinding?.fixSnippet).toContain('autocomplete="new-password"');
    expect(pmFinding?.fixSnippet).not.toContain('current-password');

    // Email field in a form with password autocomplete hints recommends username
    const emailAcFinding = form.findings.find(
      (f) => f.ruleId === 'missing-or-unrecognised-autocomplete' && f.fieldLabel?.includes('Email'),
    );
    expect(emailAcFinding?.fixSnippet).toContain('autocomplete="username"');

    // Unlabelled confirm_password preserves its valid autocomplete="new-password"
    const confirmUnlabelled = form.findings.find(
      (f) => f.ruleId === 'unlabelled-field' && f.fieldLabel?.includes('confirm_password'),
    );
    expect(confirmUnlabelled?.fixSnippet).toContain('autocomplete="new-password"');
    expect(confirmUnlabelled?.fixSnippet).not.toContain('current-password');

    // Flat findings carry selector, line, sourceFile, and pageUrl for coding agents
    expect(diag.findings.length).toBeGreaterThanOrEqual(3);
    const flatConfirm = diag.findings.find((f) => f.id === confirmUnlabelled?.id)!;
    expect(flatConfirm.selector).toBe('form input#su-confirm');
    expect(flatConfirm.line).toBe(10);
    expect(flatConfirm.sourceFile).toBe('signup.html');
    expect(flatConfirm.pageUrl).toBe('https://shop.example/signup');

    // Form without password/address cues gets clean "Form 1" fallback name
    const genericFormSession = parsePageHtmlAsDomSnapshotNode(
      '<html><body><form><input id="promo" name="promo" type="text" /></form></body></html>',
      { fileName: 'promo.html', url: 'https://shop.example/promo' },
    );
    const genericDiag = diagnoseSession(genericFormSession);
    expect(genericDiag.markers[0]!.forms[0]!.displayName).toBe('Form 1');

    // filterDiagnosis filters severity and owner and recalculates totalFindings cleanly
    const errorsOnly = filterDiagnosis(diag, { severities: ['error'], owners: ['site'] });
    expect(errorsOnly.totalFindings.warning).toBe(0);
    expect(errorsOnly.totalFindings.error).toBe(errorsOnly.findings.length);
    expect(errorsOnly.findings.every((f) => f.severity === 'error' && f.owner === 'site')).toBe(
      true,
    );
  });

  it('triggers gpm-autocomplete-invariants-broken even when NO type="password" input exists on the form', () => {
    const html = `<!doctype html><html><body>
      <form id="broken-auth">
        <label for="u">Email</label>
        <input id="u" name="email" type="email" />
        <label for="p">Password</label>
        <input id="p" name="password" type="text" autocomplete="new-password" />
      </form>
    </body></html>`;
    const diag = diagnoseSession(
      parsePageHtmlAsDomSnapshotNode(html, {
        fileName: 'step1.html',
        url: 'https://shop.example/step1',
      }),
    );
    const form = diag.markers[0]!.forms[0]!;
    expect(form.findings.some((f) => f.ruleId === 'gpm-autocomplete-invariants-broken')).toBe(true);
    const emailAc = form.findings.find(
      (f) => f.ruleId === 'missing-or-unrecognised-autocomplete' && f.fieldLabel?.includes('Email'),
    );
    expect(emailAc?.fixSnippet).toContain('autocomplete="username"');
  });

  it('produces structured Problem/Fix summaries, observed Chrome code, and attribute-level diff highlights', () => {
    const html = `<!doctype html><html><body>
      <form id="checkout">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" autocomplete="username email" />
        <label for="contact-email">Work email</label>
        <input id="contact-email" type="email" required />
      </form>
    </body></html>`;
    const diag = diagnoseSession(
      parsePageHtmlAsDomSnapshotNode(html, {
        fileName: 'checkout.html',
        url: 'https://shop.example/checkout',
      }),
    );
    const findings = diag.markers[0]!.forms[0]!.findings;

    const badAc = findings.find(
      (f) =>
        f.ruleId === 'missing-or-unrecognised-autocomplete' && f.title.includes('username email'),
    )!;
    expect(badAc.problemSummary).toContain('autocomplete="username email"');
    expect(badAc.fixSummary).toContain('autocomplete="email"');

    const badAcDiff = buildFindingDiffSpans(badAc);
    expect(badAcDiff.currentSource).toBe('html');
    expect(badAcDiff.fixKind).toBe('html');
    const delTokens = badAcDiff.currentLines
      .flat()
      .filter((s) => s.kind === 'del')
      .map((s) => s.text);
    const addTokens = badAcDiff.fixLines
      .flat()
      .filter((s) => s.kind === 'add')
      .map((s) => s.text);
    expect(delTokens).toContain('autocomplete="username email"');
    expect(addTokens).toContain('autocomplete="email"');

    const missingName = findings.find((f) => f.ruleId === 'missing-field-name')!;
    expect(missingName.problemSummary).toContain('Missing attribute: name');
    expect(missingName.fixSummary).toContain('Add name="contact-email"');
    const missingNameDiff = buildFindingDiffSpans(missingName);
    const addedAttrs = missingNameDiff.fixLines
      .flat()
      .filter((s) => s.kind === 'add')
      .map((s) => s.text);
    expect(addedAttrs).toContain('name="contact-email"');

    // Markdown includes explicit Problem, Current HTML, and Fix labels
    const md = formatDiagnosisMarkdown(diag);
    expect(md).toContain('**Problem:**');
    expect(md).toContain('**Current HTML:**');
    expect(md).toContain('**Fix:**');

    // Chrome internals-only logs synthesize observedCode and detect JS fixes
    const internalsDiag = diagnoseSession(
      parseInternalsSessionNode([
        { html: afHtml, fileName: 'autofill-internals-sample.html' },
        { html: pwmHtml, fileName: 'password-manager-internals-sample.html' },
      ]),
    );
    const jsFinding = internalsDiag.findings.find((f) => f.ruleId === 'js-clobbered-autofill')!;
    expect(jsFinding.problemSummary).toContain('Page JS cleared');
    expect(jsFinding.fixSummary).toContain('Sync controlled state');
    expect(jsFinding.observedCode).toContain('cleared by page JS');
    const jsDiff = buildFindingDiffSpans(jsFinding);
    expect(jsDiff.currentSource).toBe('chrome-log');
    expect(jsDiff.fixKind).toBe('js');

    const pmFinding = internalsDiag.findings.find(
      (f) => f.ruleId === 'gpm-autocomplete-invariants-broken',
    )!;
    expect(pmFinding.observedCode).toContain('type="text"');
    expect(pmFinding.observedCode).toContain('autocomplete="new-password"');
    const pmDiff = buildFindingDiffSpans(pmFinding);
    const pmDels = pmDiff.currentLines
      .flat()
      .filter((s) => s.kind === 'del')
      .map((s) => s.text);
    expect(pmDels).toContain('type="text"');
  });
});
