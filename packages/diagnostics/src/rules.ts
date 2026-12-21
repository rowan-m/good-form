import type { FieldRecord, FormTimeline, SessionModel } from '@good-form/parsers';
import type {
  FieldDisplaySummary,
  Finding,
  FormDiagnosis,
  LifecycleStageKey,
  MarkerDiagnosis,
  SessionDiagnosis,
  Severity,
  StageState,
  StageSummary,
} from './types.js';

const DOCS = {
  autofill: {
    url: 'https://web.dev/learn/forms/autofill',
    label: 'web.dev: Help users avoid re-entering data',
  },
  labels: {
    url: 'https://web.dev/learn/forms/accessibility',
    label: 'web.dev: Help users access forms',
  },
  fields: {
    url: 'https://web.dev/learn/forms/fields',
    label: 'web.dev: Form fields and labels',
  },
  autocompleteAttr: {
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete',
    label: 'MDN: HTML autocomplete attribute',
  },
  signIn: {
    url: 'https://web.dev/articles/sign-in-form-best-practices',
    label: 'web.dev: Sign-in form best practices',
  },
  signUp: {
    url: 'https://web.dev/articles/sign-up-form-best-practices',
    label: 'web.dev: Sign-up form best practices',
  },
  payment: {
    url: 'https://web.dev/articles/payment-and-address-form-best-practices',
    label: 'web.dev: Payment and address form best practices',
  },
  otp: {
    url: 'https://web.dev/articles/sms-otp-form',
    label: 'web.dev: SMS OTP form best practices',
  },
  sharedAutofill: {
    url: 'https://developer.chrome.com/blog/shared-autofill',
    label: 'Chrome Developers: Shared Autofill across iframes',
  },
  autofillEvent: {
    url: 'https://developer.chrome.com/blog/autofill-event-origin-trial',
    label: 'Chrome Developers: Autofill event and dynamic refills',
  },
} as const;

const VALID_WHATWG_TOKENS = new Set([
  'name',
  'honorific-prefix',
  'given-name',
  'additional-name',
  'family-name',
  'honorific-suffix',
  'nickname',
  'username',
  'new-password',
  'current-password',
  'one-time-code',
  'organization-title',
  'organization',
  'street-address',
  'address-line1',
  'address-line2',
  'address-line3',
  'address-level4',
  'address-level3',
  'address-level2',
  'address-level1',
  'country',
  'country-name',
  'postal-code',
  'cc-name',
  'cc-given-name',
  'cc-additional-name',
  'cc-family-name',
  'cc-number',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'cc-csc',
  'cc-type',
  'transaction-currency',
  'transaction-amount',
  'language',
  'bday',
  'bday-day',
  'bday-month',
  'bday-year',
  'sex',
  'url',
  'photo',
  'tel',
  'tel-country-code',
  'tel-national',
  'tel-area-code',
  'tel-local',
  'tel-local-prefix',
  'tel-local-suffix',
  'tel-extension',
  'email',
  'impp',
]);

const MODIFIER_TOKENS = new Set(['shipping', 'billing', 'home', 'work', 'mobile', 'fax', 'pager']);

const GARBAGE_SUPPRESSION_TOKENS = new Set([
  'nope',
  'none',
  'false',
  'disabled',
  'chrome-off',
  'nofill',
  'do-not-autofill',
  'new-account',
]);

const PASSWORD_OVERALL_TYPES = new Set([
  'PASSWORD',
  'ACCOUNT_CREATION_PASSWORD',
  'NEW_PASSWORD',
  'CONFIRMATION_PASSWORD',
  'NOT_PASSWORD',
]);

const NOISE_FIELD_NAMES = new Set(['g-recaptcha-response', 'h-captcha-response']);

const WRONG_AUTOCOMPLETE_SUGGESTIONS: Record<string, string> = {
  phone: 'tel',
  telephone: 'tel',
  mobile: 'tel',
  'phone-number': 'tel',
  zip: 'postal-code',
  zipcode: 'postal-code',
  'zip-code': 'postal-code',
  postcode: 'postal-code',
  city: 'address-level2',
  town: 'address-level2',
  state: 'address-level1',
  province: 'address-level1',
  region: 'address-level1',
  'first-name': 'given-name',
  firstname: 'given-name',
  fname: 'given-name',
  'last-name': 'family-name',
  lastname: 'family-name',
  lname: 'family-name',
  surname: 'family-name',
  'full-name': 'name',
  fullname: 'name',
  address: 'street-address',
  street: 'street-address',
  'card-number': 'cc-number',
  cardnumber: 'cc-number',
  ccnum: 'cc-number',
  cvv: 'cc-csc',
  cvc: 'cc-csc',
  'security-code': 'cc-csc',
  expiry: 'cc-exp',
  expiration: 'cc-exp',
  'exp-date': 'cc-exp',
  password: 'current-password',
  pass: 'current-password',
  otp: 'one-time-code',
  code: 'one-time-code',
  company: 'organization',
  'country-code': 'country',
};

const CORE_AUTOFILL_TOKENS_FOR_ATTR_CHECK = new Set([
  'name',
  'given-name',
  'family-name',
  'email',
  'username',
  'new-password',
  'current-password',
  'one-time-code',
  'organization',
  'street-address',
  'address-line1',
  'address-line2',
  'address-level1',
  'address-level2',
  'country',
  'country-name',
  'postal-code',
  'cc-name',
  'cc-number',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'cc-csc',
  'tel',
  'tel-national',
]);

const NON_AUTOFILL_DOM_INPUT_TYPES = new Set([
  'hidden',
  'checkbox',
  'radio',
  'file',
  'range',
  'color',
  'date',
  'time',
  'datetime-local',
  'week',
  'month',
  'search',
]);

export function inferExpectedAutocompleteFromDom(
  field: FieldRecord,
  form: FormTimeline,
  formHasPassword: boolean,
): { token: string; assignedToIdOrName?: string; reason: string } | null {
  const inputType = (field.inputType ?? 'text').toLowerCase();
  if (NON_AUTOFILL_DOM_INPUT_TYPES.has(inputType)) return null;

  const domNameLower = (field.domName ?? '').trim().toLowerCase();
  const domIdLower = (field.domId ?? '').trim().toLowerCase();
  const combined = [
    field.domName,
    field.domId,
    field.label,
    field.domNearbyLabel,
    field.placeholder,
    field.ariaLabel,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // Direct WHATWG token placed in name or id instead of autocomplete (except generic <textarea>)
  if (inputType !== 'textarea') {
    if (CORE_AUTOFILL_TOKENS_FOR_ATTR_CHECK.has(domNameLower)) {
      return {
        token: domNameLower,
        assignedToIdOrName: `name="${field.domName}"`,
        reason: `attribute name="${field.domName}" matches standard autocomplete token "${domNameLower}"`,
      };
    }
    if (CORE_AUTOFILL_TOKENS_FOR_ATTR_CHECK.has(domIdLower)) {
      return {
        token: domIdLower,
        assignedToIdOrName: `id="${field.domId}"`,
        reason: `attribute id="${field.domId}" matches standard autocomplete token "${domIdLower}"`,
      };
    }
  }

  const formText = [
    form.formName,
    ...form.fields.map((f) => `${f.label} ${f.domName ?? ''} ${f.domId ?? ''}`),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const isCardForm =
    /\b(card\s*number|cc-number|credit\s*card|debit\s*card|cvv|cvc)\b/.test(formText) ||
    form.fields.some((f) => f.overallType?.startsWith('CREDIT_CARD_'));
  const hasAddressContext =
    /\b(street|postal|zip|postcode|city|address\s*line|shipping|billing)\b/.test(formText);

  if (inputType === 'password') {
    const looksNew =
      /\b(new|create|confirm|repeat|register|sign[\s_-]*up|choose)\b/.test(combined) ||
      form.fields.filter((f) => f.inputType === 'password').length >= 2;
    return {
      token: looksNew ? 'new-password' : 'current-password',
      reason: 'password input',
    };
  }

  if (inputType === 'email' || /\be-?mail\b/.test(combined)) {
    const isPrimaryLoginId = formHasPassword && !/\b(backup|recovery|secondary)\b/.test(combined);
    return {
      token: isPrimaryLoginId ? 'username' : 'email',
      reason: isPrimaryLoginId ? 'email login field in a password form' : 'email input',
    };
  }

  if (
    inputType === 'tel' ||
    (inputType !== 'textarea' &&
      /\b(phone|telephone|mobile|cell\s*phone|whatsapp|telegram)\b/.test(combined))
  ) {
    return { token: 'tel', reason: 'telephone input' };
  }

  if (inputType === 'textarea') {
    if (
      /\b(street\s*address|mailing\s*address|shipping\s*address|billing\s*address)\b/.test(combined)
    ) {
      return { token: 'street-address', reason: 'street address textarea' };
    }
    return null;
  }

  if (
    /\b(one[\s_-]*time|verification[\s_-]*code|\botp\b|2fa|auth(?:entication)?[\s_-]*code)\b/.test(
      combined,
    )
  ) {
    return { token: 'one-time-code', reason: 'one-time verification code input' };
  }
  if (/\b(card[\s_-]*number|cc[\s_-]*num)\b/.test(combined)) {
    return { token: 'cc-number', reason: 'payment card number input' };
  }
  if (isCardForm && /\b(cvv|cvc|security[\s_-]*code|csc)\b/.test(combined)) {
    return { token: 'cc-csc', reason: 'payment card security code input' };
  }
  if (isCardForm && /\b(expir|cc[\s_-]*exp|mm\s*\/\s*yy)\b/.test(combined)) {
    return { token: 'cc-exp', reason: 'payment card expiry input' };
  }
  if (isCardForm && /\b(name\s+on\s+card|cardholder)\b/.test(combined)) {
    return { token: 'cc-name', reason: 'cardholder name input' };
  }
  if (/\b(first[\s_-]*name|given[\s_-]*name)\b/.test(combined)) {
    return { token: 'given-name', reason: 'given name input' };
  }
  if (/\b(last[\s_-]*name|family[\s_-]*name|surname)\b/.test(combined)) {
    return { token: 'family-name', reason: 'family name input' };
  }
  if (
    /\b(full[\s_-]*name|your[\s_-]*name|applicant[\s_-]*name|contact[\s_-]*name|account[\s_-]*holder)\b/.test(
      combined,
    ) ||
    /^(full\s+)?name\s*\*?$/i.test((field.label || field.domNearbyLabel || '').trim())
  ) {
    return { token: 'name', reason: 'full name input' };
  }
  if (
    /\b(street[\s_-]*address|address[\s_-]*line[\s_-]*1|billing[\s_-]*address|shipping[\s_-]*address)\b/.test(
      combined,
    )
  ) {
    return { token: 'address-line1', reason: 'street address input' };
  }
  if (/\b(address[\s_-]*line[\s_-]*2|apartment|apt\b|suite)\b/.test(combined)) {
    return { token: 'address-line2', reason: 'address line 2 input' };
  }
  if (/\b(postal[\s_-]*code|zip[\s_-]*code|postcode|\bzip\b)\b/.test(combined)) {
    return { token: 'postal-code', reason: 'postal / ZIP code input' };
  }
  if (/\bcountry\b/.test(combined)) {
    return { token: 'country', reason: 'country input' };
  }
  if (/\b(city|town)\b/.test(combined)) {
    return { token: 'address-level2', reason: 'city input' };
  }
  if (hasAddressContext && /\b(state|province|county)\b/.test(combined)) {
    return { token: 'address-level1', reason: 'state / province input' };
  }
  if (formHasPassword && /\b(username|user[\s_-]*name|login[\s_-]*id)\b/.test(combined)) {
    return { token: 'username', reason: 'username input in a password form' };
  }
  if (/\b(company[\s_-]*name|organization|organisation)\b/.test(combined)) {
    return { token: 'organization', reason: 'organization input' };
  }

  return null;
}

const OVERALL_TO_RECOMMENDED_TOKEN: Record<string, string> = {
  NAME_FULL: 'name',
  NAME_FIRST: 'given-name',
  NAME_LAST: 'family-name',
  EMAIL_ADDRESS: 'email',
  PHONE_HOME_WHOLE_NUMBER: 'tel',
  PHONE_HOME_CITY_AND_NUMBER: 'tel-national',
  ADDRESS_HOME_LINE1: 'address-line1',
  ADDRESS_HOME_LINE2: 'address-line2',
  ADDRESS_HOME_STREET_ADDRESS: 'street-address',
  ADDRESS_HOME_CITY: 'address-level2',
  ADDRESS_HOME_STATE: 'address-level1',
  ADDRESS_HOME_ZIP: 'postal-code',
  ADDRESS_HOME_COUNTRY: 'country',
  CREDIT_CARD_NAME_FULL: 'cc-name',
  CREDIT_CARD_NUMBER: 'cc-number',
  CREDIT_CARD_EXP_DATE_2_DIGIT_YEAR: 'cc-exp',
  CREDIT_CARD_EXP_DATE_4_DIGIT_YEAR: 'cc-exp',
  CREDIT_CARD_EXP_MONTH: 'cc-exp-month',
  CREDIT_CARD_EXP_2_DIGIT_YEAR: 'cc-exp-year',
  CREDIT_CARD_EXP_4_DIGIT_YEAR: 'cc-exp-year',
  CREDIT_CARD_VERIFICATION_CODE: 'cc-csc',
  ONE_TIME_CODE: 'one-time-code',
  USERNAME: 'username',
  SINGLE_USERNAME: 'username',
};

export interface AutocompleteValidation {
  status: 'valid' | 'off' | 'on' | 'garbage' | 'invalid';
  normalized: string;
  fieldToken?: string;
}

export function validateAutocompleteValue(raw: string): AutocompleteValidation {
  // Password Manager logs replace spaces with underscores (e.g. username_email, shipping_postal-code).
  const normalized = raw.trim().toLowerCase().replace(/_/g, ' ');
  if (normalized === 'off') return { status: 'off', normalized };
  if (normalized === 'on') return { status: 'on', normalized };
  if (GARBAGE_SUPPRESSION_TOKENS.has(normalized)) {
    return { status: 'garbage', normalized };
  }

  let tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { status: 'invalid', normalized };

  if (tokens[0]!.startsWith('section-')) {
    tokens = tokens.slice(1);
  }
  if (tokens[0] === 'shipping' || tokens[0] === 'billing') {
    tokens = tokens.slice(1);
  }
  if (tokens[0] && MODIFIER_TOKENS.has(tokens[0])) {
    tokens = tokens.slice(1);
  }
  if (tokens.length >= 2 && tokens.at(-1) === 'webauthn') {
    tokens = tokens.slice(0, -1);
  }
  if (tokens.length === 1 && VALID_WHATWG_TOKENS.has(tokens[0]!)) {
    return { status: 'valid', normalized, fieldToken: tokens[0] };
  }
  return { status: 'invalid', normalized };
}

function fieldDisplayLabel(field: FieldRecord): string {
  if (field.label && field.name && field.label.toLowerCase() !== field.name.toLowerCase()) {
    return `${field.label} (${field.name})`;
  }
  return (
    field.label ||
    field.name ||
    (field.fieldIndex !== undefined ? `Field ${field.fieldIndex}` : 'Unnamed field')
  );
}

const UNSTABLE_ID_PATTERNS: RegExp[] = [
  // React 18 (:r0:, :R1a:) and React 19 («r0», «R1a») useId() output
  /^[:«][Rr][a-zA-Z0-9_-]+[:»]$/,
  // UUID v4 / random hex identifiers
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
];

export function isUnstableGeneratedId(rawName: string): boolean {
  const trimmed = rawName.trim();
  if (!trimmed) return false;
  return UNSTABLE_ID_PATTERNS.some((re) => re.test(trimmed));
}

function suggestFieldName(field: FieldRecord, domToken?: string): string {
  const current = (field.domName || field.name).trim();
  if (current && !isUnstableGeneratedId(current)) return current;
  const fromType = OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''] ?? domToken;
  if (fromType) return fromType;
  const rawSlug = (field.label || field.domNearbyLabel || '')
    .toLowerCase()
    .replace(/\*+/g, '')
    .replace(/[^a-z0-9]+/g, '-');
  let start = 0;
  let end = rawSlug.length;
  while (start < end && rawSlug[start] === '-') start += 1;
  while (end > start && rawSlug[end - 1] === '-') end -= 1;
  const slug = rawSlug.slice(start, end).slice(0, 32);
  if (slug) return slug;
  return field.fieldIndex !== undefined ? `field-${field.fieldIndex}` : 'field';
}

function isClassifiedFillableType(type: string | undefined): boolean {
  if (!type) return false;
  return ![
    'UNKNOWN_TYPE',
    'EMPTY_TYPE',
    'NO_SERVER_DATA',
    'SEARCH_TERM',
    'HTML_TYPE_UNSPECIFIED',
  ].includes(type);
}

function isEffectivelyHidden(field: FieldRecord, formHasAnyVisibleField: boolean): boolean {
  if (field.inputType === 'hidden') return true;
  // When Chrome parses a background tab before layout, every field is reported as isVisible=false.
  // Only treat isVisible=false as a hidden control when at least one sibling field is visible.
  return field.isVisible === false && formHasAnyVisibleField;
}

export function isBackgroundNoiseForm(form: FormTimeline, findings: Finding[]): boolean {
  if (findings.some((f) => f.severity === 'error' || f.severity === 'warning')) return false;
  if (form.fillEvents.length > 0 || form.submissionEvents.length > 0 || form.pmParsingOutput) {
    return false;
  }
  if (form.fields.length === 0) return true;
  const anyVisible = form.fields.some((f) => f.isVisible === true);
  const allCaptchaOrHidden = form.fields.every(
    (f) => NOISE_FIELD_NAMES.has(f.name) || isEffectivelyHidden(f, anyVisible),
  );
  if (allCaptchaOrHidden) return true;
  const allUnknown = form.fields.every((f) => !isClassifiedFillableType(f.overallType));
  if (
    form.sources.includes('dom-snapshot') &&
    !form.isSyntheticUnowned &&
    form.fields.some((f) => !isEffectivelyHidden(f, anyVisible) && f.inputType !== 'search')
  ) {
    return false;
  }
  return allUnknown && form.abortReasons.length === 0;
}

function describeSkipReason(
  skipReason: string,
  detail: string | undefined,
  field: FieldRecord,
  fillingProduct: string | undefined,
): {
  owner: Finding['owner'];
  severity: Severity;
  explanation: string;
  fixSnippet?: string;
  doc: (typeof DOCS)[keyof typeof DOCS];
} {
  const lower = `${skipReason} ${detail ?? ''}`.toLowerCase();
  const isAddressInCardFill =
    fillingProduct?.toLowerCase().includes('creditcard') &&
    (field.overallType?.startsWith('ADDRESS_') || field.htmlType?.includes('POSTAL_CODE'));

  if (isAddressInCardFill) {
    return {
      owner: 'browser',
      severity: 'warning',
      explanation: `Chrome skipped "${fieldDisplayLabel(field)}" during a Credit Card fill (${skipReason}). Chrome separates payment card fills from address fills, so billing ZIP or country inputs placed inside a card form stay blank until the user fills them manually.`,
      fixSnippet: `<!-- Keep billing address fields in an address section (or separate step) rather than inside a card-only widget -->\n<input name="${field.name || 'postalCode'}" autocomplete="billing postal-code">`,
      doc: DOCS.payment,
    };
  }

  if (
    lower.includes('iframe') ||
    lower.includes('security policy') ||
    lower.includes('cross-origin')
  ) {
    return {
      owner: 'site',
      severity: 'error',
      explanation: `Chrome blocked autofill on "${fieldDisplayLabel(field)}" due to cross-origin iframe security policy (${skipReason}).`,
      fixSnippet: `<iframe src="https://psp.example/card" allow="shared-autofill"></iframe>`,
      doc: DOCS.sharedAutofill,
    };
  }

  if (lower.includes('not part of filled section')) {
    return {
      owner: 'site',
      severity: 'warning',
      explanation: `Chrome skipped "${fieldDisplayLabel(field)}" because it was assigned to a different autofill section ("${field.section ?? 'other'}") than the field that triggered the fill.`,
      fixSnippet: `<!-- Ensure fields meant to fill together share the same section prefix (or omit conflicting shipping/billing tokens) -->\n<input name="${field.name || 'field'}" autocomplete="shipping ${OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''] ?? 'postal-code'}">`,
      doc: DOCS.autofill,
    };
  }

  if (lower.includes('invisible') || lower.includes('unfocusable')) {
    return {
      owner: 'site',
      severity: 'warning',
      explanation: `Chrome skipped "${fieldDisplayLabel(field)}" because the control was hidden or not focusable when autofill ran. Dynamic or multi-step forms that reveal inputs after fill need an autofill event refill.`,
      fixSnippet: `form.addEventListener('autofill', async (event) => {\n  revealDependentFields();\n  if (typeof event.refill === 'function') {\n    await event.refill();\n  }\n});`,
      doc: DOCS.autofillEvent,
    };
  }

  if (lower.includes('user') && lower.includes('modified')) {
    return {
      owner: 'check',
      severity: 'warning',
      explanation: `Chrome skipped "${fieldDisplayLabel(field)}" because it detected the field as already modified (either by the user or by page JavaScript).`,
      doc: DOCS.autofillEvent,
    };
  }

  if (lower.includes('value in field') || lower.includes('not empty')) {
    return {
      owner: 'check',
      severity: 'info',
      explanation: `Chrome skipped "${fieldDisplayLabel(field)}" because it already contained a pre-filled value (${skipReason}).`,
      doc: DOCS.autofill,
    };
  }

  const detailSuffix = detail && detail !== skipReason ? ` (${detail})` : '';
  return {
    owner: 'check',
    severity: 'warning',
    explanation: `Chrome skipped "${fieldDisplayLabel(field)}" during autofill: ${skipReason}${detailSuffix}.`,
    doc: DOCS.autofill,
  };
}

function diagnoseForm(form: FormTimeline): FormDiagnosis {
  const findings: Finding[] = [];
  let seq = 0;
  const push = (f: Omit<Finding, 'id' | 'formId'>): void => {
    findings.push({
      id: `${form.id}-d${++seq}`,
      formId: form.id,
      ...f,
    });
  };

  const formHasAnyVisibleField = form.fields.some((f) => f.isVisible === true);
  const isPasswordOnlyPmForm =
    form.sources.includes('password-manager-internals') &&
    form.fields.length > 0 &&
    form.fields.every((f) => f.inputType === 'password' || f.pmRole !== undefined);

  // Rule 1: aborted-form-parsing
  for (const abort of form.abortReasons) {
    const isLowFields = abort.message === 'LocalHeuristicDidNotFindEnoughFillableFields';
    // Address/Payments heuristics ignore password fields, so password-only forms always emit this.
    if (isLowFields && isPasswordOnlyPmForm) continue;
    push({
      ruleId: 'aborted-form-parsing',
      stage: 'parsed',
      severity: isLowFields ? 'warning' : 'error',
      owner: 'site',
      title: isLowFields
        ? 'Too few recognisable fields for heuristic autofill'
        : `Chrome aborted parsing this form (${abort.message})`,
      explanation: isLowFields
        ? 'Chrome did not find enough recognisable autofillable fields to classify the form via heuristics, so it produced no heuristic types.'
        : `Chrome stopped before classifying this form: ${abort.detail}.`,
      fixSnippet: `<!-- Wrap inputs in a <form> with explicit autocomplete tokens so Chrome does not depend on field-count heuristics -->\n<form action="/checkout" method="post">\n  <input name="email" type="email" autocomplete="email">\n</form>`,
      docUrl: DOCS.autofill.url,
      docLabel: DOCS.autofill.label,
      rawLogIds: [abort.rawLogId],
    });
  }

  const formHasPassword = form.fields.some(
    (f) => f.inputType === 'password' || PASSWORD_OVERALL_TYPES.has(f.overallType ?? ''),
  );
  const domOnlyForm =
    form.sources.includes('dom-snapshot') &&
    !form.sources.includes('autofill-internals') &&
    !form.sources.includes('password-manager-internals');

  // Rule 2: unowned-synthetic-form
  const fillableVisibleFields = form.fields.filter(
    (f) =>
      !isEffectivelyHidden(f, formHasAnyVisibleField) &&
      !NOISE_FIELD_NAMES.has(f.name) &&
      (isClassifiedFillableType(f.overallType) ||
        (!f.overallType && Boolean(inferExpectedAutocompleteFromDom(f, form, formHasPassword)))),
  );
  if (form.isSyntheticUnowned && (fillableVisibleFields.length > 0 || form.fillEvents.length > 0)) {
    push({
      ruleId: 'unowned-synthetic-form',
      stage: 'parsed',
      severity: 'warning',
      owner: 'site',
      title: 'Inputs are outside a <form> element (merged into a synthetic page form)',
      explanation: `These ${fillableVisibleFields.length || form.fields.length} controls have no enclosing <form> tag. Chrome merges every unowned input on the page into one synthetic form (renderer id 0) and drops submit button text hints, increasing cross-section overfills and classification mistakes.`,
      fixSnippet: `<!-- Wrap each logical flow (sign-in, shipping, payment) in its own <form> -->\n<form action="/submit" method="post">\n  <!-- inputs for this flow -->\n  <button type="submit">Continue</button>\n</form>`,
      docUrl: DOCS.autofill.url,
      docLabel: DOCS.autofill.label,
      rawLogIds: form.rawLogIds.slice(0, 2),
    });
  }

  // Only run parsed-identifier checks on real/actionable forms so unrelated
  // background noise inputs stay filtered out by isBackgroundNoiseForm().
  const hasVisibleNonSearchControl = form.fields.some(
    (f) => !isEffectivelyHidden(f, formHasAnyVisibleField) && f.inputType !== 'search',
  );
  const formIsActionable = form.isSyntheticUnowned
    ? fillableVisibleFields.length > 0 || form.fillEvents.length > 0
    : form.fields.some(
        (f) =>
          isClassifiedFillableType(f.overallType) ||
          Boolean(inferExpectedAutocompleteFromDom(f, form, formHasPassword)),
      ) ||
      form.fillEvents.length > 0 ||
      form.submissionEvents.length > 0 ||
      Boolean(form.pmParsingOutput) ||
      (form.sources.includes('dom-snapshot') && hasVisibleNonSearchControl);

  // Rule 2a: <form autocomplete="off">
  if (
    formIsActionable &&
    !form.isSyntheticUnowned &&
    form.formAutocompleteAttr?.trim().toLowerCase() === 'off'
  ) {
    push({
      ruleId: 'missing-or-unrecognised-autocomplete',
      stage: 'classified',
      severity: 'warning',
      owner: 'site',
      title: 'autocomplete="off" set on the <form> element',
      explanation:
        'Chrome ignores autocomplete="off" on forms containing login, address, or payment inputs and falls back to heuristics. Remove autocomplete="off" from <form> and set explicit standard tokens on each user-data field.',
      fixSnippet: `<form action="${form.actionUrl ?? '/submit'}" method="post">\n  <!-- Set explicit autocomplete tokens on each control -->\n</form>`,
      docUrl: DOCS.autocompleteAttr.url,
      docLabel: DOCS.autocompleteAttr.label,
      rawLogIds: form.rawLogIds.slice(0, 2),
    });
  }

  // Rule 2d: unlinked-label (always run on captured DOM labels, even outside <form>)
  const fieldsWithAdjacentUnlinkedLabel = new Set<string>();
  if (form.domLabels && form.domLabels.length > 0) {
    for (const lbl of form.domLabels) {
      const labelTitle = lbl.text || '(empty label)';
      if (lbl.htmlFor !== null) {
        const trimmedFor = lbl.htmlFor.trim();
        if (!trimmedFor) {
          push({
            ruleId: 'unlinked-label',
            stage: 'parsed',
            severity: 'error',
            owner: 'site',
            title: `Empty for="" attribute on <label> "${labelTitle}"`,
            explanation:
              'A <label> with an empty for attribute is not associated with any form control. Clicking it will not focus the input and assistive technologies cannot link the label.',
            fixSnippet: `<label for="field-id">${lbl.text || 'Field label'}</label>\n<input id="field-id" name="field-id">`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: form.rawLogIds.slice(0, 2),
          });
        } else if (lbl.targetExists === false) {
          const matchingByName = lbl.matchesNameInsteadOfId
            ? form.fields.find((f) => f.domName === trimmedFor || f.name === trimmedFor)
            : undefined;
          if (matchingByName) {
            fieldsWithAdjacentUnlinkedLabel.add(matchingByName.key);
          }
          push({
            ruleId: 'unlinked-label',
            stage: 'parsed',
            severity: 'error',
            owner: 'site',
            fieldKey: matchingByName?.key,
            fieldLabel: matchingByName ? fieldDisplayLabel(matchingByName) : undefined,
            title: lbl.matchesNameInsteadOfId
              ? `<label for="${trimmedFor}"> matches a name attribute instead of an id`
              : `<label for="${trimmedFor}"> points to a missing id "${trimmedFor}"`,
            explanation: lbl.matchesNameInsteadOfId
              ? `The label "${labelTitle}" uses for="${trimmedFor}", which matches a control's name attribute rather than an id. The for attribute only targets an element's id, so the label is unlinked.`
              : `No element with id="${trimmedFor}" exists in the document, leaving the label "${labelTitle}" unlinked.`,
            fixSnippet: `<label for="${trimmedFor}">${lbl.text || trimmedFor}</label>\n<input id="${trimmedFor}" name="${matchingByName?.domName || trimmedFor}">`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: matchingByName?.rawLogIds.slice(0, 2) ?? form.rawLogIds.slice(0, 2),
          });
        } else if (lbl.targetExists === true && lbl.targetIsLabelable === false) {
          push({
            ruleId: 'unlinked-label',
            stage: 'parsed',
            severity: 'error',
            owner: 'site',
            title: `<label for="${trimmedFor}"> targets a non-labelable element`,
            explanation: `The element with id="${trimmedFor}" is not a labelable HTML control (such as <input>, <select>, or <textarea>), so "${labelTitle}" does not label a form field.`,
            fixSnippet: `<!-- Point for="" to the actual <input>, <select>, or <textarea> id, or use a heading/<p> with aria-labelledby for non-input widgets -->`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: form.rawLogIds.slice(0, 2),
          });
        }
      } else if (!lbl.hasNestedControl) {
        if (lbl.looksLikeGroupHeading) {
          push({
            ruleId: 'unlinked-label',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            title: `<label> "${labelTitle}" is used as a heading over custom buttons or controls`,
            explanation:
              '<label> can only label a single native form control (<input>, <select>, <textarea>). Using <label> as a group title over <button> toggles triggers browser form issues and cannot be fixed by adding a for attribute.',
            fixSnippet: `<!-- Use <fieldset><legend> with native radio inputs, or a <p>/heading with aria-labelledby on a role="group"/"radiogroup" -->\n<fieldset>\n  <legend>${lbl.text || 'Choose an option'}</legend>\n  <!-- native <input type="radio"> options -->\n</fieldset>`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: form.rawLogIds.slice(0, 2),
          });
        } else if (lbl.nearbyFieldIndex !== undefined) {
          const matchedField =
            form.fields.find((f) => f.fieldIndex === lbl.nearbyFieldIndex) ??
            form.fields[lbl.nearbyFieldIndex];
          if (matchedField) {
            fieldsWithAdjacentUnlinkedLabel.add(matchedField.key);
            const domHint = !matchedField.overallType
              ? inferExpectedAutocompleteFromDom(matchedField, form, formHasPassword)
              : null;
            const suggested = suggestFieldName(matchedField, domHint?.token);
            const targetId = matchedField.domId || suggested;
            const recommendedAc =
              OVERALL_TO_RECOMMENDED_TOKEN[matchedField.overallType ?? ''] ?? domHint?.token;
            const acSnippet = recommendedAc ? ` autocomplete="${recommendedAc}"` : '';
            push({
              ruleId: 'unlinked-label',
              stage: 'parsed',
              severity: 'error',
              owner: 'site',
              fieldKey: matchedField.key,
              fieldLabel: fieldDisplayLabel(matchedField),
              title: `<label> "${labelTitle}" is not linked to "${fieldDisplayLabel(matchedField)}"`,
              explanation:
                'This <label> has neither a matching for attribute nor a nested control. Clicking the label will not focus the input, assistive technologies cannot reliably announce it, and Chrome Autofill must guess the label by proximity.',
              fixSnippet: `<label for="${targetId}">${lbl.text || suggested}</label>\n<input id="${targetId}" name="${matchedField.domName || suggested}"${acSnippet}>`,
              docUrl: DOCS.labels.url,
              docLabel: DOCS.labels.label,
              rawLogIds: matchedField.rawLogIds.slice(0, 2),
            });
          }
        } else {
          push({
            ruleId: 'unlinked-label',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            title: `<label> "${labelTitle}" has neither a for attribute nor a nested control`,
            explanation:
              'An unassociated <label> does not label any form control. Add a matching for/id pair, wrap the control inside <label>, or replace <label> with a heading or <legend> if it titles a group.',
            fixSnippet: `<label for="field-id">${lbl.text || 'Label'}</label>\n<input id="field-id" name="field-id">`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: form.rawLogIds.slice(0, 2),
          });
        }
      }
    }
  }

  // Duplicate id checks apply even outside strictly fillable forms (always invalid HTML)
  const reportedDupIds = new Set<string>();
  for (const field of form.fields) {
    if (
      field.domId &&
      field.duplicateIdCount &&
      field.duplicateIdCount > 1 &&
      !reportedDupIds.has(field.domId)
    ) {
      reportedDupIds.add(field.domId);
      push({
        ruleId: 'duplicate-field-id',
        stage: 'parsed',
        severity: 'error',
        owner: 'site',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `Duplicate id="${field.domId}" appears ${field.duplicateIdCount} times in the document`,
        explanation:
          'HTML id attributes must be unique across the page. Duplicate IDs break <label for="..."> targeting, ARIA references, and browser field disambiguation.',
        fixSnippet: `<!-- Ensure every control has a unique id while keeping a stable semantic name -->\n<input id="${field.domId}-1" name="${field.domName || field.domId}">`,
        docUrl: DOCS.fields.url,
        docLabel: DOCS.fields.label,
        rawLogIds: field.rawLogIds.slice(0, 2),
      });
    }
  }

  if (formIsActionable) {
    // Rule 2b: missing-field-name-or-id, missing-field-name, unstable-field-identifier, unlabelled-field
    const visibleActionableFields = form.fields.filter(
      (f) => !isEffectivelyHidden(f, formHasAnyVisibleField) && !NOISE_FIELD_NAMES.has(f.name),
    );
    for (const field of visibleActionableFields) {
      const domHint = !field.overallType
        ? inferExpectedAutocompleteFromDom(field, form, formHasPassword)
        : null;
      const suggested = suggestFieldName(field, domHint?.token);
      const recommendedAc = OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''] ?? domHint?.token;
      const acSnippet = recommendedAc ? ` autocomplete="${recommendedAc}"` : '';

      if (field.hasDomId !== undefined && field.hasDomName !== undefined) {
        if (!field.hasDomId && !field.hasDomName) {
          push({
            ruleId: 'missing-field-name-or-id',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            fieldKey: field.key,
            fieldLabel: fieldDisplayLabel(field),
            title: `Missing both id and name attributes on "${fieldDisplayLabel(field)}"`,
            explanation:
              'Neither a name nor an id attribute is set on this control. Without stable identifiers, Chrome field signatures collapse across similar controls, labels cannot use for/id, and native FormData omits the field.',
            fixSnippet: `<label for="${suggested}">${field.label || suggested}</label>\n<input id="${suggested}" name="${suggested}"${acSnippet}>`,
            docUrl: DOCS.fields.url,
            docLabel: DOCS.fields.label,
            rawLogIds: field.rawLogIds.slice(0, 2),
          });
        } else if (field.hasDomId && !field.hasDomName) {
          if (isUnstableGeneratedId(field.domId ?? '')) {
            push({
              ruleId: 'unstable-field-identifier',
              stage: 'parsed',
              severity: 'warning',
              owner: 'site',
              fieldKey: field.key,
              fieldLabel: fieldDisplayLabel(field),
              title: `Unstable generated id "${field.domId}" without a stable name on "${fieldDisplayLabel(field)}"`,
              explanation:
                'This control relies on a runtime-generated id (such as React useId() or a UUID) and omits a name attribute. Changing identifiers across builds or renders breaks server-side field signatures and crowdsourced predictions.',
              fixSnippet: `<!-- Keep a generated id for <label for> if needed, but always add a stable semantic name -->\n<input id="${field.domId}" name="${suggested}"${acSnippet}>`,
              docUrl: DOCS.autofill.url,
              docLabel: DOCS.autofill.label,
              rawLogIds: field.rawLogIds.slice(0, 2),
            });
          } else {
            push({
              ruleId: 'missing-field-name',
              stage: 'parsed',
              severity: 'warning',
              owner: 'site',
              fieldKey: field.key,
              fieldLabel: fieldDisplayLabel(field),
              title: `Missing name attribute on "${fieldDisplayLabel(field)}" (only id="${field.domId}" is set)`,
              explanation:
                'Chrome copied the id attribute into its internal field name because the HTML name attribute is missing. Omitting name excludes the control from standard form submission and FormData, and ties Autofill field signatures to the element id (which breaks if id is later changed to a generated value like React useId()).',
              fixSnippet: `<input id="${field.domId}" name="${suggested}"${acSnippet}>`,
              docUrl: DOCS.fields.url,
              docLabel: DOCS.fields.label,
              rawLogIds: field.rawLogIds.slice(0, 2),
            });
          }
        } else if (field.hasDomName && isUnstableGeneratedId(field.domName ?? '')) {
          push({
            ruleId: 'unstable-field-identifier',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            fieldKey: field.key,
            fieldLabel: fieldDisplayLabel(field),
            title: `Unstable generated name "${field.domName}" on "${fieldDisplayLabel(field)}"`,
            explanation:
              'A runtime-generated value (such as React useId() or a UUID) is used as the name attribute. Changing names across renders or builds breaks server-side field signatures and crowdsourced predictions.',
            fixSnippet: `<input id="${field.domId || suggested}" name="${suggested}"${acSnippet}>`,
            docUrl: DOCS.autofill.url,
            docLabel: DOCS.autofill.label,
            rawLogIds: field.rawLogIds.slice(0, 2),
          });
        }
      } else {
        const trimmedName = field.name.trim();
        if (!trimmedName) {
          push({
            ruleId: 'missing-field-name-or-id',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            fieldKey: field.key,
            fieldLabel: fieldDisplayLabel(field),
            title: `Missing both id and name attributes on "${fieldDisplayLabel(field)}"`,
            explanation:
              'Chrome logged an empty Name for this control, meaning neither a name nor an id attribute is set. Without stable identifiers, field signatures collapse across similar controls and Chrome relies solely on surrounding text heuristics.',
            fixSnippet: `<label for="${suggested}">${field.label || suggested}</label>\n<input id="${suggested}" name="${suggested}"${acSnippet}>`,
            docUrl: DOCS.autofill.url,
            docLabel: DOCS.autofill.label,
            rawLogIds: field.rawLogIds.slice(0, 2),
          });
        } else if (isUnstableGeneratedId(trimmedName)) {
          push({
            ruleId: 'unstable-field-identifier',
            stage: 'parsed',
            severity: 'warning',
            owner: 'site',
            fieldKey: field.key,
            fieldLabel: fieldDisplayLabel(field),
            title: `Unstable generated identifier "${trimmedName}" on "${fieldDisplayLabel(field)}"`,
            explanation:
              'Chrome fell back to a runtime-generated id (such as React useId() or a UUID) because no stable name attribute was set. Changing identifiers across builds or renders breaks server-side field signatures and crowdsourced predictions.',
            fixSnippet: `<!-- Keep a generated id for <label for> if needed, but always add a stable semantic name -->\n<input id="${trimmedName}" name="${suggested}"${acSnippet}>`,
            docUrl: DOCS.autofill.url,
            docLabel: DOCS.autofill.label,
            rawLogIds: field.rawLogIds.slice(0, 2),
          });
        }
      }

      // Rule 2e: unlabelled-field (requires DOM label inspection)
      if (field.linkedLabelTexts !== undefined) {
        if (field.brokenAriaLabelledByIds && field.brokenAriaLabelledByIds.length > 0) {
          push({
            ruleId: 'unlabelled-field',
            stage: 'parsed',
            severity: 'error',
            owner: 'site',
            fieldKey: field.key,
            fieldLabel: fieldDisplayLabel(field),
            title: `aria-labelledby on "${fieldDisplayLabel(field)}" references missing id(s): ${field.brokenAriaLabelledByIds.join(', ')}`,
            explanation:
              'The aria-labelledby attribute points to an element ID that does not exist in the document, leaving assistive technologies and browsers without a valid accessible name.',
            fixSnippet: `<label for="${field.domId || suggested}">${field.label || field.placeholder || suggested}</label>\n<input id="${field.domId || suggested}" name="${field.domName || suggested}"${acSnippet}>`,
            docUrl: DOCS.labels.url,
            docLabel: DOCS.labels.label,
            rawLogIds: field.rawLogIds.slice(0, 2),
          });
        } else if (
          field.linkedLabelTexts.length === 0 &&
          !fieldsWithAdjacentUnlinkedLabel.has(field.key)
        ) {
          if (!field.ariaLabel && !field.ariaLabelledBy) {
            const labelSuggestion = field.placeholder || suggested;
            push({
              ruleId: 'unlabelled-field',
              stage: 'parsed',
              severity: 'error',
              owner: 'site',
              fieldKey: field.key,
              fieldLabel: fieldDisplayLabel(field),
              title: `No associated <label> or accessible name on "${fieldDisplayLabel(field)}"`,
              explanation: field.placeholder
                ? `This control relies on placeholder="${field.placeholder}" instead of a <label>. Placeholders disappear when typing, fail accessibility checks, and provide a weaker signal to Autofill than a real <label>.`
                : 'This control has no associated <label>, aria-label, or aria-labelledby. Add a visible <label for="..."> element matching the input id.',
              fixSnippet: `<label for="${field.domId || suggested}">${labelSuggestion}</label>\n<input id="${field.domId || suggested}" name="${field.domName || suggested}"${acSnippet}>`,
              docUrl: DOCS.labels.url,
              docLabel: DOCS.labels.label,
              rawLogIds: field.rawLogIds.slice(0, 2),
            });
          } else if (field.ariaLabel && !field.ariaLabelledBy) {
            push({
              ruleId: 'unlabelled-field',
              stage: 'parsed',
              severity: 'info',
              owner: 'site',
              fieldKey: field.key,
              fieldLabel: fieldDisplayLabel(field),
              title: `"${fieldDisplayLabel(field)}" uses aria-label without a visible <label>`,
              explanation: `This control has aria-label="${field.ariaLabel}" but no associated <label> element. Where layout allows, a visible <label for="..."> improves click-to-focus usability and Autofill label extraction.`,
              fixSnippet: `<label for="${field.domId || suggested}">${field.ariaLabel}</label>\n<input id="${field.domId || suggested}" name="${field.domName || suggested}"${acSnippet}>`,
              docUrl: DOCS.labels.url,
              docLabel: DOCS.labels.label,
              rawLogIds: field.rawLogIds.slice(0, 2),
            });
          }
        }
      }
    }

    // Rule 2c: duplicate-field-signature (internals) or duplicate name attribute (DOM-only)
    const bySignature = new Map<string, FieldRecord[]>();
    const byDomName = new Map<string, FieldRecord[]>();
    for (const field of visibleActionableFields) {
      if (field.inputType === 'radio' || field.inputType === 'checkbox') continue;
      if (field.fieldSignature) {
        const list = bySignature.get(field.fieldSignature) ?? [];
        list.push(field);
        bySignature.set(field.fieldSignature, list);
      } else if (field.domName) {
        const list = byDomName.get(field.domName) ?? [];
        list.push(field);
        byDomName.set(field.domName, list);
      }
    }
    for (const [sig, group] of bySignature) {
      if (group.length < 2) continue;
      const labels = group.map((f) => `"${fieldDisplayLabel(f)}"`).join(', ');
      const sampleSnippets = group
        .slice(0, 3)
        .map((f, idx) => {
          const base = suggestFieldName(f);
          const uniqueName = group.some((other, j) => j < idx && suggestFieldName(other) === base)
            ? `${base}-${idx + 1}`
            : base;
          return `<input id="${uniqueName}" name="${uniqueName}">`;
        })
        .join('\n');
      push({
        ruleId: 'duplicate-field-signature',
        stage: 'parsed',
        severity: 'warning',
        owner: 'site',
        fieldKey: group[0]!.key,
        fieldLabel: group.map((f) => fieldDisplayLabel(f)).join(' / '),
        title: `${group.length} fields share identical Chrome signature ${sig} (${labels})`,
        explanation:
          'Chrome computes each field signature from its control type and name/id. When multiple controls omit name and id (or reuse the same name), they collide onto one signature, degrading Autofill server predictions and field disambiguation.',
        fixSnippet: `<!-- Give every distinct control a unique, stable semantic name and id -->\n${sampleSnippets}`,
        docUrl: DOCS.autofill.url,
        docLabel: DOCS.autofill.label,
        rawLogIds: group.flatMap((f) => f.rawLogIds.slice(0, 1)).slice(0, 4),
      });
    }
    for (const [dupName, group] of byDomName) {
      if (group.length < 2) continue;
      const labels = group.map((f) => `"${fieldDisplayLabel(f)}"`).join(', ');
      push({
        ruleId: 'duplicate-field-signature',
        stage: 'parsed',
        severity: 'warning',
        owner: 'site',
        fieldKey: group[0]!.key,
        fieldLabel: group.map((f) => fieldDisplayLabel(f)).join(' / '),
        title: `${group.length} fields share duplicate name="${dupName}" (${labels})`,
        explanation:
          'Multiple distinct non-radio/checkbox controls reuse the same name attribute, causing Chrome field signatures to collide and overwriting values in form submission payloads.',
        fixSnippet: group
          .slice(0, 3)
          .map((f, idx) => `<input id="${dupName}-${idx + 1}" name="${dupName}-${idx + 1}">`)
          .join('\n'),
        docUrl: DOCS.fields.url,
        docLabel: DOCS.fields.label,
        rawLogIds: group.flatMap((f) => f.rawLogIds.slice(0, 1)).slice(0, 4),
      });
    }
  }

  // Rule 3: missing-or-unrecognised-autocomplete
  for (const field of form.fields) {
    if (isEffectivelyHidden(field, formHasAnyVisibleField) || NOISE_FIELD_NAMES.has(field.name)) {
      continue;
    }

    const domHint = !field.overallType
      ? inferExpectedAutocompleteFromDom(field, form, formHasPassword)
      : null;

    if (field.autocompleteAttrPresent === true && field.autocompleteAttr === '') {
      const recommended =
        OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''] ?? domHint?.token ?? 'on';
      push({
        ruleId: 'missing-or-unrecognised-autocomplete',
        stage: 'classified',
        severity: 'error',
        owner: 'site',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `Empty autocomplete="" attribute on "${fieldDisplayLabel(field)}"`,
        explanation:
          'An empty autocomplete attribute is invalid HTML and triggers a Chrome DevTools issue. Either set a standard WHATWG token or remove the empty attribute.',
        fixSnippet: `<input name="${suggestFieldName(field, domHint?.token)}" autocomplete="${recommended}">`,
        docUrl: DOCS.autocompleteAttr.url,
        docLabel: DOCS.autocompleteAttr.label,
        rawLogIds: field.rawLogIds.slice(0, 2),
      });
    } else if (field.autocompleteAttr !== undefined && field.autocompleteAttr !== '') {
      const check = validateAutocompleteValue(field.autocompleteAttr);
      if (check.status === 'invalid' || check.status === 'garbage' || check.status === 'off') {
        const isLoginIdentityField =
          formHasPassword &&
          (field.inputType === 'email' ||
            field.inputType === 'text' ||
            field.overallType === 'EMAIL_ADDRESS' ||
            field.pmRole === 'username');
        const wellIntendedSuggestion = WRONG_AUTOCOMPLETE_SUGGESTIONS[check.normalized];
        let fallbackToken = 'username';
        if (field.inputType === 'password') fallbackToken = 'current-password';
        else if (field.inputType === 'email') fallbackToken = 'email';

        let recommended: string;
        if (wellIntendedSuggestion) {
          recommended = wellIntendedSuggestion;
        } else if (isLoginIdentityField) {
          recommended = 'username';
        } else {
          recommended =
            OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''] ??
            domHint?.token ??
            fallbackToken;
        }

        const fieldLabel = fieldDisplayLabel(field);
        let title: string;
        let explanation: string;
        if (check.status === 'off') {
          title = `autocomplete="off" on "${fieldLabel}"`;
          explanation =
            'Chrome ignores autocomplete="off" on most sign-in, address, and payment inputs and falls back to heuristics or server predictions. Set an explicit standard token for user data fields.';
        } else if (check.status === 'garbage') {
          title = `Non-standard suppression value autocomplete="${check.normalized}" on "${fieldLabel}"`;
          explanation = `Invented tokens like "${check.normalized}" are ignored as unrecognised values and force heuristic fallbacks. Use a standard WHATWG token for user fields.`;
        } else if (wellIntendedSuggestion) {
          title = `Non-standard autocomplete="${check.normalized}" on "${fieldLabel}" (use "${wellIntendedSuggestion}")`;
          explanation = `"${check.normalized}" is not a standard WHATWG autocomplete token. Use "${wellIntendedSuggestion}" instead so Chrome recognises the field deterministically.`;
        } else {
          title = `Invalid autocomplete="${check.normalized}" on "${fieldLabel}"`;
          explanation = `"${check.normalized}" is not a valid WHATWG autocomplete token (for example, combining two field types like "username email" is invalid). Chrome silently ignores the attribute and guesses via heuristics.`;
        }

        push({
          ruleId: 'missing-or-unrecognised-autocomplete',
          stage: 'classified',
          severity: check.status === 'invalid' ? 'error' : 'warning',
          owner: 'site',
          fieldKey: field.key,
          fieldLabel,
          title,
          explanation,
          fixSnippet: `<input name="${suggestFieldName(field, recommended)}" type="${field.inputType ?? 'text'}" autocomplete="${recommended}">`,
          docUrl: DOCS.autocompleteAttr.url,
          docLabel: DOCS.autocompleteAttr.label,
          rawLogIds: field.rawLogIds.slice(0, 2),
        });
      }
    } else if (
      isClassifiedFillableType(field.overallType) &&
      !PASSWORD_OVERALL_TYPES.has(field.overallType ?? '') &&
      (!field.htmlType ||
        field.htmlType === 'HTML_TYPE_UNSPECIFIED' ||
        field.htmlType === 'HTML_TYPE_UNRECOGNIZED')
    ) {
      const recommended = OVERALL_TO_RECOMMENDED_TOKEN[field.overallType ?? ''];
      push({
        ruleId: 'missing-or-unrecognised-autocomplete',
        stage: 'classified',
        severity: 'warning',
        owner: 'site',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `Missing or unrecognised autocomplete token on "${fieldDisplayLabel(field)}"`,
        explanation: `Chrome classified this field as ${field.overallType} using ${field.heuristicType && field.heuristicType !== 'UNKNOWN_TYPE' ? 'heuristics' : 'predictions'} because no valid HTML autocomplete token was recognised.`,
        fixSnippet: recommended
          ? `<input name="${suggestFieldName(field, recommended)}" autocomplete="${recommended}">`
          : undefined,
        docUrl: DOCS.autofill.url,
        docLabel: DOCS.autofill.label,
        rawLogIds: field.rawLogIds.slice(0, 2),
      });
    } else if (domOnlyForm && domHint) {
      push({
        ruleId: 'missing-or-unrecognised-autocomplete',
        stage: 'classified',
        severity: 'warning',
        owner: 'site',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: domHint.assignedToIdOrName
          ? `Autocomplete token "${domHint.token}" placed in ${domHint.assignedToIdOrName} instead of autocomplete on "${fieldDisplayLabel(field)}"`
          : `Missing autocomplete="${domHint.token}" on "${fieldDisplayLabel(field)}"`,
        explanation: domHint.assignedToIdOrName
          ? `This control sets ${domHint.assignedToIdOrName} (which matches a standard WHATWG autofill token) but omits the autocomplete attribute. Set autocomplete="${domHint.token}" explicitly so browsers do not have to guess.`
          : `This ${domHint.reason} has no autocomplete attribute, so browsers must fall back to language-dependent heuristics. Set autocomplete="${domHint.token}" explicitly.`,
        fixSnippet: `<input id="${field.domId || suggestFieldName(field, domHint.token)}" name="${suggestFieldName(field, domHint.token)}" autocomplete="${domHint.token}">`,
        docUrl: DOCS.autofill.url,
        docLabel: DOCS.autofill.label,
        rawLogIds: field.rawLogIds.slice(0, 2),
      });
    }
  }

  // Rule 4: heuristic-misfire
  const hasCardNumber = form.fields.some(
    (f) => f.overallType === 'CREDIT_CARD_NUMBER' || f.htmlType === 'HTML_TYPE_CREDIT_CARD_NUMBER',
  );
  for (const field of form.fields) {
    if (isEffectivelyHidden(field, formHasAnyVisibleField)) continue;

    // 4a: Standalone CVC on non-payment form (2FA/OTP collision)
    if (
      !hasCardNumber &&
      (field.overallType === 'CREDIT_CARD_STANDALONE_VERIFICATION_CODE' ||
        field.overallType === 'CREDIT_CARD_VERIFICATION_CODE')
    ) {
      push({
        ruleId: 'heuristic-misfire',
        stage: 'classified',
        severity: 'error',
        owner: 'site',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `Numeric input "${fieldDisplayLabel(field)}" matched as a credit card CVC`,
        explanation:
          'Chrome matched a credit card security code heuristic on a form with no card number - a common collision on 2FA or verification code inputs that causes card CVCs to be suggested in login flows.',
        fixSnippet: `<input name="${field.name || 'otp'}" inputmode="numeric" autocomplete="one-time-code">`,
        docUrl: DOCS.otp.url,
        docLabel: DOCS.otp.label,
        rawLogIds: field.rawLogIds.slice(0, 2),
      });
    }

    // 4b: EMAIL_ADDRESS regex colliding with a username field that lacks valid autocomplete="username"
    const acVal = field.autocompleteAttr ? validateAutocompleteValue(field.autocompleteAttr) : null;
    if (
      field.pmRole === 'username' &&
      field.overallType === 'EMAIL_ADDRESS' &&
      acVal?.fieldToken !== 'username'
    ) {
      const regexEvidence = field.heuristicMatches.find((m) => m.regex === 'EMAIL_ADDRESS');
      push({
        ruleId: 'heuristic-misfire',
        stage: 'classified',
        severity: 'warning',
        owner: 'check',
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `Sign-in field "${fieldDisplayLabel(field)}" triggered Address Email heuristics`,
        explanation: regexEvidence
          ? `Chrome's EMAIL_ADDRESS regex matched "${regexEvidence.matchedSubstring}" in ${regexEvidence.matchIn} ("${regexEvidence.value}") while Password Manager treats this input as the username. Explicit autocomplete="username" avoids Address Autofill competing with Password Manager.`
          : 'Address Autofill classified this login username input as EMAIL_ADDRESS. Set autocomplete="username" explicitly so Password Manager takes clear ownership.',
        fixSnippet: `<input name="${field.name || 'username'}" autocomplete="username">`,
        docUrl: DOCS.signIn.url,
        docLabel: DOCS.signIn.label,
        rawLogIds: regexEvidence ? [regexEvidence.rawLogId] : field.rawLogIds.slice(0, 2),
      });
    }
  }

  // Rule 5: gpm-autocomplete-invariants-broken
  if (
    form.sources.includes('password-manager-internals') ||
    (form.sources.includes('dom-snapshot') && formHasPassword)
  ) {
    const usernameFields: FieldRecord[] = [];
    const currentPwFields: FieldRecord[] = [];
    const newPwFields: FieldRecord[] = [];
    const nonPwWithPwToken: FieldRecord[] = [];

    for (const f of form.fields) {
      if (!f.autocompleteAttr) continue;
      const v = validateAutocompleteValue(f.autocompleteAttr);
      if (v.fieldToken === 'username') usernameFields.push(f);
      if (v.fieldToken === 'current-password') currentPwFields.push(f);
      if (v.fieldToken === 'new-password') newPwFields.push(f);
      if (
        (v.fieldToken === 'current-password' || v.fieldToken === 'new-password') &&
        f.inputType &&
        f.inputType !== 'password'
      ) {
        nonPwWithPwToken.push(f);
      }
    }

    const violations: string[] = [];
    const involvedField =
      nonPwWithPwToken[0] ?? usernameFields[1] ?? currentPwFields[1] ?? newPwFields[2];
    if (usernameFields.length > 1) {
      violations.push(
        `${usernameFields.length} inputs have autocomplete="username" (max 1 allowed)`,
      );
    }
    if (currentPwFields.length > 1) {
      violations.push(
        `${currentPwFields.length} inputs have autocomplete="current-password" (max 1 allowed)`,
      );
    }
    if (newPwFields.length > 2) {
      violations.push(
        `${newPwFields.length} inputs have autocomplete="new-password" (max 2 allowed)`,
      );
    }
    for (const bad of nonPwWithPwToken) {
      violations.push(
        `"${fieldDisplayLabel(bad)}" uses autocomplete="${bad.autocompleteAttr}" on type="${bad.inputType}" (password tokens require type="password")`,
      );
    }

    if (violations.length > 0) {
      push({
        ruleId: 'gpm-autocomplete-invariants-broken',
        stage: 'classified',
        severity: 'error',
        owner: 'site',
        fieldKey: involvedField?.key,
        fieldLabel: involvedField ? fieldDisplayLabel(involvedField) : undefined,
        title: 'Password Manager autocomplete rules violated (hints discarded)',
        explanation: `Chrome Password Manager enforces strict per-form invariants and silently ignores all autocomplete attributes on a form if any one fails: ${violations.join('; ')}.`,
        fixSnippet: `<form action="/login" method="post">\n  <input name="username" type="email" autocomplete="username">\n  <input name="password" type="password" autocomplete="current-password">\n</form>`,
        docUrl: DOCS.signIn.url,
        docLabel: DOCS.signIn.label,
        rawLogIds: [
          ...(involvedField?.rawLogIds.slice(0, 1) ?? []),
          ...(form.pmParsingOutput ? [form.pmParsingOutput.rawLogId] : []),
        ],
      });
    }
  }

  // Rule 6: field-skipped-on-fill
  for (const field of form.fields) {
    const seenSkipReasons = new Set<string>();
    for (const attempt of field.fillAttempts) {
      if (attempt.status !== 'skipped') continue;
      const reason = attempt.skipReason ?? attempt.detail ?? 'Skipped';
      const dedupeKey = `${attempt.fillingProduct ?? ''}|${reason.toLowerCase()}`;
      if (seenSkipReasons.has(dedupeKey)) continue;
      seenSkipReasons.add(dedupeKey);
      const described = describeSkipReason(reason, attempt.detail, field, attempt.fillingProduct);
      push({
        ruleId: 'field-skipped-on-fill',
        stage: 'filled',
        severity: described.severity,
        owner: described.owner,
        fieldKey: field.key,
        fieldLabel: fieldDisplayLabel(field),
        title: `"${fieldDisplayLabel(field)}" skipped during ${attempt.fillingProduct ?? 'autofill'} fill (${reason})`,
        explanation: described.explanation,
        fixSnippet: described.fixSnippet,
        docUrl: described.doc.url,
        docLabel: described.doc.label,
        rawLogIds: [attempt.rawLogId],
      });
    }
  }

  // Rule 7: js-clobbered-autofill
  for (const field of form.fields) {
    for (const mod of field.jsModifications) {
      const cleared = mod.newStructure.length === 0 && mod.oldStructure.length > 0;
      const truncated = !cleared && mod.newStructure.length < mod.oldStructure.length;
      let severity: Severity = 'info';
      if (cleared) severity = 'error';
      else if (truncated) severity = 'warning';

      const isPhone = field.inputType === 'tel' || field.overallType?.startsWith('PHONE_');
      const fieldLabel = fieldDisplayLabel(field);
      const phoneHint = isPhone
        ? ' For local phone inputs with maxlength="10", use autocomplete="tel-national" instead of "tel".'
        : '';
      let title: string;
      let explanation: string;
      if (cleared) {
        title = `Page JavaScript cleared "${fieldLabel}" right after autofill`;
        explanation = `Right after Chrome autofilled "${fieldLabel}" (value shape '${mod.oldStructure}'), site JavaScript reset it to empty (''). Check input/change event handlers and framework controlled-input state.`;
      } else if (truncated) {
        title = `Page JavaScript shortened "${fieldLabel}" after autofill`;
        explanation = `Site JavaScript shortened the autofilled value from shape '${mod.oldStructure}' (${mod.oldStructure.length} chars) to '${mod.newStructure}' (${mod.newStructure.length} chars).${phoneHint}`;
      } else {
        title = `Page JavaScript modified "${fieldLabel}" after autofill`;
        explanation = `Site JavaScript reformatted the autofilled value from '${mod.oldStructure}' to '${mod.newStructure}'. Verify the formatted value passes form validation.`;
      }

      push({
        ruleId: 'js-clobbered-autofill',
        stage: 'postFillJs',
        severity,
        owner: 'site',
        fieldKey: field.key,
        fieldLabel,
        title,
        explanation,
        fixSnippet: isPhone
          ? `<input name="${field.name || 'phone'}" type="tel" autocomplete="tel-national">`
          : `// Ensure controlled state syncs from input events instead of resetting the field value on autofill`,
        docUrl: isPhone ? DOCS.payment.url : DOCS.autofillEvent.url,
        docLabel: isPhone ? DOCS.payment.label : DOCS.autofillEvent.label,
        rawLogIds: [mod.rawLogId],
      });
    }
  }

  // Rule 8: save-or-import-blocked
  for (const ev of form.submissionEvents) {
    if (
      ev.kind === 'import-failed' ||
      ev.kind === 'card-upload-disabled' ||
      ev.kind === 'card-upload-not-offered' ||
      ev.kind === 'suggestion-suppressed' ||
      ev.kind === 'pm-decision'
    ) {
      push({
        ruleId: 'save-or-import-blocked',
        stage: 'saved',
        severity: ev.kind === 'suggestion-suppressed' ? 'warning' : 'info',
        owner: 'check',
        title:
          ev.kind === 'suggestion-suppressed'
            ? 'Autofill suggestions were suppressed'
            : 'Chrome did not save or import data from this form',
        explanation: ev.detail,
        docUrl: DOCS.autofill.url,
        docLabel: DOCS.autofill.label,
        rawLogIds: [ev.rawLogId],
      });
    }
  }

  // Rule 9: devtools-form-issue (fallback for any CDP Audits.FormIssues not already covered above)
  if (form.devtoolsIssues && form.devtoolsIssues.length > 0) {
    const emittedRules = new Set(findings.map((f) => f.ruleId));
    const alreadyCoveredByRule: Record<string, Finding['ruleId']> = {
      FormEmptyIdAndNameAttributesForInputError: 'missing-field-name-or-id',
      FormLabelHasNeitherForNorNestedInput: 'unlinked-label',
      FormLabelHasNeitherForNorNestedInputError: 'unlinked-label',
      FormLabelForNameError: 'unlinked-label',
      FormLabelForMatchesNonExistingIdError: 'unlinked-label',
      FormDuplicateIdForInputError: 'duplicate-field-id',
      FormInputWithNoLabelError: 'unlabelled-field',
      FormAriaLabelledByToNonExistingId: 'unlabelled-field',
      FormAriaLabelledByToNonExistingIdError: 'unlabelled-field',
      FormAutocompleteAttributeEmptyError: 'missing-or-unrecognised-autocomplete',
      FormInputHasWrongButWellIntendedAutocompleteValueError:
        'missing-or-unrecognised-autocomplete',
      FormInputAssignedAutocompleteValueToIdOrNameAttributeError:
        'missing-or-unrecognised-autocomplete',
    };
    const seenIssueKeys = new Set<string>();
    for (const issue of form.devtoolsIssues) {
      const coveringRule = alreadyCoveredByRule[issue.errorType];
      if (coveringRule && emittedRules.has(coveringRule)) continue;
      const dedupeKey = `${issue.errorType}|${issue.fieldId ?? ''}|${issue.fieldName ?? ''}|${issue.labelText ?? ''}`;
      if (seenIssueKeys.has(dedupeKey)) continue;
      seenIssueKeys.add(dedupeKey);
      const targetField = form.fields.find(
        (f) =>
          (issue.fieldId && (f.domId === issue.fieldId || f.name === issue.fieldId)) ||
          (issue.fieldName && (f.domName === issue.fieldName || f.name === issue.fieldName)),
      );
      const attrSuffix = issue.violatingNodeAttribute
        ? ` on attribute "${issue.violatingNodeAttribute}"`
        : '';
      push({
        ruleId: 'devtools-form-issue',
        stage: issue.errorType.includes('Autocomplete') ? 'classified' : 'parsed',
        severity: 'warning',
        owner: 'site',
        fieldKey: targetField?.key,
        fieldLabel: targetField ? fieldDisplayLabel(targetField) : issue.labelText,
        title: `Chrome DevTools form issue: ${issue.errorType}`,
        explanation: issue.detail || `Chrome DevTools reported ${issue.errorType}${attrSuffix}.`,
        docUrl: DOCS.fields.url,
        docLabel: DOCS.fields.label,
        rawLogIds: form.rawLogIds.slice(0, 2),
      });
    }
  }

  const counts = {
    error: findings.filter((f) => f.severity === 'error').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  const stages = computeLifecycleStages(form, findings);
  const displayName = buildFormDisplayName(form);
  const isNoise = isBackgroundNoiseForm(form, findings);

  return {
    form,
    displayName,
    isBackgroundNoise: isNoise,
    stages,
    findings,
    counts,
  };
}

function highestSeverity(findings: Finding[]): StageState {
  if (findings.some((f) => f.severity === 'error')) return 'error';
  if (findings.some((f) => f.severity === 'warning')) return 'warning';
  return 'ok';
}

function computeLifecycleStages(form: FormTimeline, findings: Finding[]): StageSummary[] {
  const byStage = (key: LifecycleStageKey) => findings.filter((f) => f.stage === key);

  const parsedFindings = byStage('parsed');
  const hasAbortFinding = parsedFindings.some((f) => f.ruleId === 'aborted-form-parsing');
  const parsedPlural = parsedFindings.length === 1 ? '' : 's';
  let parsedDetail = `${form.fields.length} fields`;
  if (hasAbortFinding) {
    parsedDetail = 'Parsing aborted';
  } else if (form.isSyntheticUnowned) {
    parsedDetail = `${form.fields.length} unowned fields`;
  } else if (parsedFindings.length > 0) {
    parsedDetail = `${form.fields.length} fields (${parsedFindings.length} issue${parsedPlural})`;
  }
  const parsed: StageSummary = {
    key: 'parsed',
    label: 'Parsed',
    state: highestSeverity(parsedFindings),
    detail: parsedDetail,
  };

  const classifiedFindings = byStage('classified');
  const classifiedPlural = classifiedFindings.length === 1 ? '' : 's';
  const classified: StageSummary = {
    key: 'classified',
    label: 'Classified',
    state: form.fields.length === 0 ? 'none' : highestSeverity(classifiedFindings),
    detail:
      classifiedFindings.length > 0
        ? `${classifiedFindings.length} issue${classifiedPlural}`
        : 'Types matched',
  };

  const filledFindings = byStage('filled');
  const filledCount = form.fields.filter((f) =>
    f.fillAttempts.some((a) => a.status === 'filled'),
  ).length;
  const skippedCount = form.fields.filter((f) =>
    f.fillAttempts.some((a) => a.status === 'skipped'),
  ).length;
  let filledState: StageState = 'none';
  let filledDetail = 'Not triggered';
  if (form.fillEvents.length > 0) {
    filledState = filledFindings.length > 0 ? highestSeverity(filledFindings) : 'ok';
    filledDetail =
      skippedCount > 0 ? `${filledCount} filled, ${skippedCount} skipped` : `${filledCount} filled`;
  }
  const filled: StageSummary = {
    key: 'filled',
    label: 'Filled',
    state: filledState,
    detail: filledDetail,
  };

  const jsFindings = byStage('postFillJs');
  const jsMods = form.fields.reduce((acc, f) => acc + f.jsModifications.length, 0);
  let postFillState: StageState;
  let postFillDetail: string;
  if (jsMods > 0) {
    postFillState = highestSeverity(jsFindings);
    postFillDetail = `${jsMods} field modified`;
  } else if (form.fillEvents.length > 0) {
    postFillState = 'ok';
    postFillDetail = 'No JS overwrites';
  } else {
    postFillState = 'none';
    postFillDetail = 'No fill recorded';
  }
  const postFillJs: StageSummary = {
    key: 'postFillJs',
    label: 'Post-fill JS',
    state: postFillState,
    detail: postFillDetail,
  };

  const savedFindings = byStage('saved');
  let savedState: StageState = 'none';
  let savedDetail = 'Not submitted';
  if (form.submissionEvents.length > 0) {
    savedState = savedFindings.length > 0 ? highestSeverity(savedFindings) : 'ok';
    savedDetail = savedFindings.length > 0 ? 'Blocked / dropped' : 'Recorded';
  }
  const saved: StageSummary = {
    key: 'saved',
    label: 'Saved',
    state: savedState,
    detail: savedDetail,
  };

  return [parsed, classified, filled, postFillJs, saved];
}

function buildFormDisplayName(form: FormTimeline): string {
  if (form.formName) return form.formName;
  if (form.isSyntheticUnowned) {
    return form.fields.length === 0 && (form.domLabels?.length ?? 0) > 0
      ? 'Unowned page labels (outside <form>)'
      : 'Unowned page inputs (no <form>)';
  }
  if (form.pmParsingOutput || form.fields.some((f) => f.inputType === 'password')) {
    return 'Sign-in / password form';
  }
  const fillProd = form.fillEvents[0]?.fillingProduct;
  if (fillProd) return `${fillProd} form`;
  const hasCard = form.fields.some((f) => f.overallType?.startsWith('CREDIT_CARD_'));
  if (hasCard) return 'Payment form';
  const hasAddr = form.fields.some((f) => f.overallType?.startsWith('ADDRESS_'));
  if (hasAddr) return 'Address form';
  return `Form #${form.formRendererId ?? form.id}`;
}

export function buildFieldDisplaySummaries(diagnosis: FormDiagnosis): FieldDisplaySummary[] {
  return diagnosis.form.fields.map((field) => {
    const fieldFindings = diagnosis.findings.filter((f) => f.fieldKey === field.key);

    const domOnly =
      diagnosis.form.sources.includes('dom-snapshot') &&
      !diagnosis.form.sources.includes('autofill-internals') &&
      !diagnosis.form.sources.includes('password-manager-internals');
    const formHasPassword = diagnosis.form.fields.some(
      (f) => f.inputType === 'password' || PASSWORD_OVERALL_TYPES.has(f.overallType ?? ''),
    );

    let htmlHintLabel = 'None';
    let htmlHintOk = false;
    if (field.autocompleteAttrPresent === true && field.autocompleteAttr === '') {
      htmlHintLabel = 'autocomplete="" (empty)';
    } else if (field.autocompleteAttr) {
      const check = validateAutocompleteValue(field.autocompleteAttr);
      htmlHintLabel = `autocomplete="${check.normalized}"`;
      htmlHintOk = check.status === 'valid';
    } else if (
      field.htmlType &&
      field.htmlType !== 'HTML_TYPE_UNSPECIFIED' &&
      field.htmlType !== 'HTML_TYPE_UNRECOGNIZED'
    ) {
      htmlHintLabel = field.htmlType
        .replace(/^HTML_TYPE_/, '')
        .toLowerCase()
        .replace(/_/g, '-');
      htmlHintOk = true;
    } else if (field.pmRole) {
      htmlHintLabel = 'None logged';
    }

    const guessParts: string[] = [];
    if (field.overallType && field.overallType !== 'UNKNOWN_TYPE') {
      guessParts.push(field.overallType);
    }
    if (field.pmRole) {
      guessParts.push(`PM: ${field.pmRole}`);
    }
    if (guessParts.length === 0 && domOnly) {
      const domHint = inferExpectedAutocompleteFromDom(field, diagnosis.form, formHasPassword);
      guessParts.push(domHint ? `DOM: ${domHint.token}` : 'DOM only');
    }
    const chromeGuessLabel = guessParts.length > 0 ? guessParts.join(' · ') : 'Unclassified';

    let fillOutcomeLabel = 'Not triggered';
    let fillOutcomeState: StageState = 'none';
    const lastAttempt = field.fillAttempts.at(-1);
    const lastJs = field.jsModifications.at(-1);
    if (lastJs && lastJs.newStructure.length === 0) {
      fillOutcomeLabel = 'Cleared by JS';
      fillOutcomeState = 'error';
    } else if (lastJs && lastJs.newStructure.length < lastJs.oldStructure.length) {
      fillOutcomeLabel = 'Shortened by JS';
      fillOutcomeState = 'warning';
    } else if (lastAttempt?.status === 'skipped') {
      fillOutcomeLabel = `Skipped: ${lastAttempt.skipReason ?? 'not filled'}`;
      fillOutcomeState = 'warning';
    } else if (lastAttempt?.status === 'filled') {
      fillOutcomeLabel = lastJs ? 'Filled (JS reformatted)' : 'Filled';
      fillOutcomeState = 'ok';
    } else if (lastAttempt?.status === 'failed') {
      fillOutcomeLabel = 'Fill failed';
      fillOutcomeState = 'error';
    }

    return {
      field,
      findings: fieldFindings,
      htmlHintLabel,
      htmlHintOk,
      chromeGuessLabel,
      fillOutcomeLabel,
      fillOutcomeState,
    };
  });
}

export function diagnoseSession(session: SessionModel): SessionDiagnosis {
  const markers: MarkerDiagnosis[] = session.markers.map((marker) => {
    const forms = marker.forms.map(diagnoseForm);
    // Sort: real forms with most errors/warnings first, background noise last
    forms.sort((a, b) => {
      if (a.isBackgroundNoise !== b.isBackgroundNoise) return a.isBackgroundNoise ? 1 : -1;
      if (b.counts.error !== a.counts.error) return b.counts.error - a.counts.error;
      if (b.counts.warning !== a.counts.warning) return b.counts.warning - a.counts.warning;
      return b.form.fields.length - a.form.fields.length;
    });
    return {
      index: marker.index,
      label: marker.label,
      forms,
    };
  });

  const totalFindings = { error: 0, warning: 0, info: 0 };
  for (const m of markers) {
    for (const f of m.forms) {
      if (f.isBackgroundNoise) continue;
      totalFindings.error += f.counts.error;
      totalFindings.warning += f.counts.warning;
      totalFindings.info += f.counts.info;
    }
  }

  return {
    metadata: session.metadata,
    markers,
    totalFindings,
    warnings: session.warnings,
  };
}
