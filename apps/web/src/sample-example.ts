import type { RawLogFileInput } from '@good-form/parsers';

const SAMPLE_AUTOFILL_LOG = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Autofill Internals</title>
  </head>
  <body>
    <div id="version-info">
      <table>
        <tr><td class="label">Version:</td><td class="version">134.0.6998.89 (official)</td></tr>
        <tr><td class="label">App Locale:</td><td class="version">en-GB</td></tr>
      </table>
    </div>
    <div id="log-entries">
      <div class="log-entry" scope="Parsing">
        <div class="log-message" message="ParsedForms">
          Parsed forms:
          <div class="form">
            <table>
              <tr><td>Form signature:</td><td>9123456789012345678 - 101</td></tr>
              <tr><td>Form name:</td><td>checkout-form</td></tr>
              <tr><td>Identifiers:</td><td>renderer id: 12, host frame: A1B2C3D4 (https://shop.example)</td></tr>
              <tr><td>Target URL:</td><td>https://shop.example/checkout</td></tr>
              <tr><td>Field 0:</td><td><table>
                <tr><td>Identifiers:</td><td>renderer id: 13, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
                <tr><td>Signature:</td><td>11111111 - 1</td></tr>
                <tr><td>Name:</td><td>full_name</td></tr>
                <tr><td>Label:</td><td>Full name</td></tr>
                <tr><td>Form control type:</td><td>text</td></tr>
                <tr><td>Type:</td><td>NAME_FULL (regex heuristic: NAME_FULL, server: [NO_SERVER_DATA])</td></tr>
                <tr><td>Section:</td><td>full_name_0_13</td></tr>
                <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
                <tr><td>Is focusable:</td><td>Yes (focusable)</td></tr>
              </table></td></tr>
              <tr><td>Field 1:</td><td><table>
                <tr><td>Identifiers:</td><td>renderer id: 14, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
                <tr><td>Signature:</td><td>22222222 - 2</td></tr>
                <tr><td>Name:</td><td>email</td></tr>
                <tr><td>Label:</td><td>Email address</td></tr>
                <tr><td>Form control type:</td><td>email</td></tr>
                <tr><td>Autocomplete attribute:</td><td>email</td></tr>
                <tr><td>Type:</td><td>EMAIL_ADDRESS (regex heuristic: EMAIL_ADDRESS, html: HTML_TYPE_EMAIL)</td></tr>
                <tr><td>Section:</td><td>full_name_0_13</td></tr>
                <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
                <tr><td>Is focusable:</td><td>Yes (focusable)</td></tr>
              </table></td></tr>
              <tr><td>Field 2:</td><td><table>
                <tr><td>Identifiers:</td><td>renderer id: 15, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
                <tr><td>Signature:</td><td>33333333 - 3</td></tr>
                <tr><td>Name:</td><td>phone</td></tr>
                <tr><td>Label:</td><td>Phone number</td></tr>
                <tr><td>Form control type:</td><td>tel</td></tr>
                <tr><td>Autocomplete attribute:</td><td>phone</td></tr>
                <tr><td>Type:</td><td>PHONE_HOME_CITY_AND_NUMBER (regex heuristic: PHONE_HOME_CITY_AND_NUMBER)</td></tr>
                <tr><td>Section:</td><td>full_name_0_13</td></tr>
                <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
                <tr><td>Is focusable:</td><td>Yes (focusable)</td></tr>
              </table></td></tr>
              <tr><td>Field 3:</td><td><table>
                <tr><td>Identifiers:</td><td>renderer id: 16, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
                <tr><td>Signature:</td><td>44444444 - 4</td></tr>
                <tr><td>Name:</td><td>street</td></tr>
                <tr><td>Label:</td><td>Street address</td></tr>
                <tr><td>Form control type:</td><td>text</td></tr>
                <tr><td>Autocomplete attribute:</td><td>address-line1</td></tr>
                <tr><td>Type:</td><td>ADDRESS_HOME_LINE1 (regex heuristic: ADDRESS_HOME_LINE1, html: HTML_TYPE_ADDRESS_LINE1)</td></tr>
                <tr><td>Section:</td><td>full_name_0_13</td></tr>
                <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
                <tr><td>Is focusable:</td><td>Yes (focusable)</td></tr>
              </table></td></tr>
              <tr><td>Field 4:</td><td><table>
                <tr><td>Identifiers:</td><td>renderer id: 17, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
                <tr><td>Signature:</td><td>55555555 - 5</td></tr>
                <tr><td>Name:</td><td>postal_code</td></tr>
                <tr><td>Label:</td><td>Postal code</td></tr>
                <tr><td>Form control type:</td><td>text</td></tr>
                <tr><td>Autocomplete attribute:</td><td>postal-code</td></tr>
                <tr><td>Type:</td><td>ADDRESS_HOME_ZIP (regex heuristic: ADDRESS_HOME_ZIP, html: HTML_TYPE_POSTAL_CODE)</td></tr>
                <tr><td>Section:</td><td>full_name_0_13</td></tr>
                <tr><td>Is visible:</td><td>Yes (visible)</td></tr>
                <tr><td>Is focusable:</td><td>Yes (focusable)</td></tr>
              </table></td></tr>
            </table>
          </div>
        </div>
      </div>

      <div class="log-entry" scope="Filling">
        <div class="log-message" message="SendFillingData">
          Sending data to fill to renderer:
          filling product: Address
          is refill: 0
          <div class="form">
            <table>
              <tr><td>Form signature:</td><td>9123456789012345678 - 101</td></tr>
              <tr><td>Form name:</td><td>checkout-form</td></tr>
              <tr><td>Identifiers:</td><td>renderer id: 12, host frame: A1B2C3D4 (https://shop.example)</td></tr>
            </table>
          </div>
          <table>
            <tr><td>Field 0: Fillable (has value: 0->1, autofilled: 0->1)</td></tr>
            <tr><td>Field 1: Fillable (has value: 0->1, autofilled: 0->1)</td></tr>
            <tr><td>Field 2: Fillable (has value: 0->1, autofilled: 0->1)</td></tr>
            <tr><td>Field 3: Fillable (has value: 0->1, autofilled: 0->1)</td></tr>
            <tr><td>Field 4: Fillable (has value: 0->1, autofilled: 0->1)</td></tr>
          </table>
        </div>
      </div>

      <div class="log-entry" scope="WebsiteModifiedFieldValue">
        <div class="log-message" message="JavaScriptChangedAutofilledValue">
          JavaScript changed an autofilled value:
          <div class="form">
            <table>
              <tr><td>Identifiers:</td><td>renderer id: 15, host frame: A1B2C3D4 (https://shop.example), host form renderer id: 12</td></tr>
              <tr><td>Name:</td><td>phone</td></tr>
              <tr><td>Form control type:</td><td>tel</td></tr>
            </table>
            Old value structure: '0000000000'
            New value structure: ''
          </div>
        </div>
      </div>
    </div>
  </body>
</html>`;

const SAMPLE_DOM_SNAPSHOT = JSON.stringify({
  format: 'good-form-dom-snapshot',
  version: 1,
  url: 'https://shop.example/checkout',
  origin: 'https://shop.example',
  title: 'Example checkout form',
  forms: [
    {
      domIndex: 0,
      idAttr: 'checkout-form',
      nameAttr: 'checkout-form',
      actionUrl: '/checkout',
      method: 'post',
      autocompleteAttr: null,
      fields: [
        {
          fieldIndex: 0,
          tag: 'input',
          inputType: 'text',
          idAttr: '',
          nameAttr: 'full_name',
          hasIdAttr: false,
          hasNameAttr: true,
          autocompleteAttr: null,
          linkedLabelTexts: [],
          nearbyLabelText: 'Full name',
          isVisible: true,
          required: true,
          outerHtmlSnippet: '<input name="full_name" type="text" required>',
        },
        {
          fieldIndex: 1,
          tag: 'input',
          inputType: 'email',
          idAttr: 'checkout-email',
          nameAttr: 'email',
          hasIdAttr: true,
          hasNameAttr: true,
          autocompleteAttr: 'email',
          linkedLabelTexts: ['Email address'],
          isVisible: true,
          required: true,
          outerHtmlSnippet:
            '<input id="checkout-email" name="email" type="email" autocomplete="email" required>',
        },
        {
          fieldIndex: 2,
          tag: 'input',
          inputType: 'tel',
          idAttr: 'checkout-phone',
          nameAttr: 'phone',
          hasIdAttr: true,
          hasNameAttr: true,
          autocompleteAttr: 'phone',
          linkedLabelTexts: ['Phone number'],
          isVisible: true,
          outerHtmlSnippet:
            '<input id="checkout-phone" name="phone" type="tel" autocomplete="phone">',
        },
        {
          fieldIndex: 3,
          tag: 'input',
          inputType: 'text',
          idAttr: 'checkout-street',
          nameAttr: 'street',
          hasIdAttr: true,
          hasNameAttr: true,
          autocompleteAttr: 'address-line1',
          linkedLabelTexts: ['Street address'],
          isVisible: true,
          outerHtmlSnippet:
            '<input id="checkout-street" name="street" type="text" autocomplete="address-line1">',
        },
        {
          fieldIndex: 4,
          tag: 'input',
          inputType: 'text',
          idAttr: 'checkout-postal',
          nameAttr: 'postal_code',
          hasIdAttr: true,
          hasNameAttr: true,
          autocompleteAttr: 'postal-code',
          linkedLabelTexts: ['Postal code'],
          isVisible: true,
          outerHtmlSnippet:
            '<input id="checkout-postal" name="postal_code" type="text" autocomplete="postal-code">',
        },
      ],
      labels: [
        {
          text: 'Full name',
          htmlFor: null,
          hasNestedControl: false,
          nearbyFieldIndex: 0,
          formDomIndex: 0,
          outerHtmlSnippet: '<label>Full name</label>',
        },
        {
          text: 'Email address',
          htmlFor: 'checkout-email',
          hasNestedControl: false,
          targetExists: true,
          targetIsLabelable: true,
          formDomIndex: 0,
          outerHtmlSnippet: '<label for="checkout-email">Email address</label>',
        },
        {
          text: 'Phone number',
          htmlFor: 'checkout-phone',
          hasNestedControl: false,
          targetExists: true,
          targetIsLabelable: true,
          formDomIndex: 0,
          outerHtmlSnippet: '<label for="checkout-phone">Phone number</label>',
        },
        {
          text: 'Street address',
          htmlFor: 'checkout-street',
          hasNestedControl: false,
          targetExists: true,
          targetIsLabelable: true,
          formDomIndex: 0,
          outerHtmlSnippet: '<label for="checkout-street">Street address</label>',
        },
        {
          text: 'Postal code',
          htmlFor: 'checkout-postal',
          hasNestedControl: false,
          targetExists: true,
          targetIsLabelable: true,
          formDomIndex: 0,
          outerHtmlSnippet: '<label for="checkout-postal">Postal code</label>',
        },
      ],
    },
  ],
});

export const SAMPLE_EXAMPLE_FILES: RawLogFileInput[] = [
  { fileName: 'example-autofill-internals.html', html: SAMPLE_AUTOFILL_LOG },
  { fileName: 'example-dom-snapshot.json', html: SAMPLE_DOM_SNAPSHOT },
];
