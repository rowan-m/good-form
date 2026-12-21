import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseInternalsSessionNode, parsePageHtmlAsDomSnapshotNode } from '@good-form/parsers/node';
import {
  diagnoseSession,
  diffMarkers,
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

    // Check JS clear finding specifically
    const jsFinding = brokenMarker.forms
      .flatMap((f) => f.findings)
      .find((d) => d.ruleId === 'js-clobbered-autofill');
    expect(jsFinding?.severity).toBe('error');
    expect(jsFinding?.owner).toBe('site');

    // Check card-form billing ZIP skip is clearly attributed as browser behaviour
    const zipFinding = brokenMarker.forms
      .flatMap((f) => f.findings)
      .find((d) => d.ruleId === 'field-skipped-on-fill');
    expect(zipFinding?.owner).toBe('browser');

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

    // Empty autocomplete="" is flagged as an error
    const emptyAc = form.findings.find(
      (f) =>
        f.ruleId === 'missing-or-unrecognised-autocomplete' && f.title.includes('autocomplete=""'),
    );
    expect(emptyAc?.severity).toBe('error');

    // Markdown marks id-only field cleanly
    const md = formatDiagnosisMarkdown(brokenDiag);
    expect(md).toContain('(id only, no name)');
    expect(md).toContain('(no id/name)');
  });
});
