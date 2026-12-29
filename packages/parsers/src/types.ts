export type LogSourceKind = 'autofill-internals' | 'password-manager-internals' | 'dom-snapshot';

export interface DomLabelSnapshot {
  text: string;
  /** Raw `for` attribute value: `null` if omitted, `""` if empty. */
  htmlFor: string | null;
  hasNestedControl: boolean;
  targetExists?: boolean;
  targetIsLabelable?: boolean;
  /** True when `for` does not match any `id`, but matches an element's `name` attribute. */
  matchesNameInsteadOfId?: boolean;
  /** True when an unlinked `<label>` sits over a non-labelable widget group (e.g. custom `<button>` toggles). */
  looksLikeGroupHeading?: boolean;
  /** Index of an adjacent unlinked control inside the same form when no `for` or nesting is used. */
  nearbyFieldIndex?: number;
  formDomIndex: number | null;
  selector?: string;
  line?: number;
  outerHtmlSnippet?: string;
}

export interface DomFieldSnapshot {
  fieldIndex: number;
  tag: 'input' | 'select' | 'textarea';
  inputType: string;
  idAttr: string;
  nameAttr: string;
  hasIdAttr: boolean;
  hasNameAttr: boolean;
  /** Raw `autocomplete` attribute value: `null` if omitted, `""` if empty. */
  autocompleteAttr: string | null;
  placeholder?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  brokenAriaLabelledByIds?: string[];
  linkedLabelTexts: string[];
  nearbyLabelText?: string;
  duplicateIdCount?: number;
  isVisible?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  inputMode?: string;
  maxLength?: number;
  selector?: string;
  line?: number;
  outerHtmlSnippet?: string;
}

export interface DomFormSnapshot {
  /** Index of `<form>` in document order, or `null` for controls outside any `<form>`. */
  domIndex: number | null;
  idAttr?: string;
  nameAttr?: string;
  actionUrl?: string;
  method?: string;
  autocompleteAttr?: string | null;
  fields: DomFieldSnapshot[];
  labels: DomLabelSnapshot[];
  submitButtons?: { text: string; type: string }[];
}

export interface DevToolsFormIssue {
  /** Blink `Audits.GenericIssueErrorType` name (e.g. `FormLabelHasNeitherForNorNestedInput`). */
  errorType: string;
  violatingNodeAttribute?: string;
  selector?: string;
  labelText?: string;
  fieldName?: string;
  fieldId?: string;
  detail?: string;
}

export interface DomSnapshotDocument {
  format: 'good-form-dom-snapshot';
  version: 1;
  url: string;
  origin: string;
  title?: string;
  capturedAt?: string;
  markerIndex?: number;
  markerLabel?: string;
  forms: DomFormSnapshot[];
  unownedLabels?: DomLabelSnapshot[];
  devtoolsIssues?: DevToolsFormIssue[];
}

export interface SessionMetadata {
  sources: LogSourceKind[];
  chromeVersion?: string;
  revision?: string;
  userAgent?: string;
  appLocale?: string;
  fileNames: string[];
}

export interface RawLogEntry {
  id: string;
  source: LogSourceKind;
  markerIndex: number;
  scope?: string;
  message?: string;
  text: string;
  html?: string;
}

export interface HeuristicMatch {
  matchIn: string;
  regex: string;
  value: string;
  matchedSubstring: string;
  rawLogId: string;
}

export interface FieldFillAttempt {
  fillingProduct?: string;
  isRefill: boolean;
  status: 'filled' | 'skipped' | 'failed';
  skipReason?: string;
  detail?: string;
  rawLogId: string;
}

export interface JsModification {
  oldStructure: string;
  newStructure: string;
  rawLogId: string;
}

export type PasswordManagerRole =
  'username' | 'password' | 'new-password' | 'confirmation-password';

export interface FieldRecord {
  key: string;
  fieldIndex?: number;
  rendererId?: string;
  fieldSignature?: string;
  hostFrame?: string;
  hostOrigin?: string;
  hostFormRendererId?: string;
  name: string;
  domId?: string;
  domName?: string;
  hasDomId?: boolean;
  hasDomName?: boolean;
  label: string;
  linkedLabelTexts?: string[];
  domNearbyLabel?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  brokenAriaLabelledByIds?: string[];
  duplicateIdCount?: number;
  placeholder?: string;
  tag?: 'input' | 'select' | 'textarea';
  inputType?: string;
  required?: boolean;
  inputMode?: string;
  maxLength?: number;
  selector?: string;
  line?: number;
  outerHtmlSnippet?: string;
  autocompleteAttr?: string;
  autocompleteAttrPresent?: boolean;
  isVisible?: boolean;
  isFocusable?: boolean;
  isEmpty?: boolean;
  section?: string;
  overallType?: string;
  htmlType?: string;
  heuristicType?: string;
  serverType?: string;
  allServerPredictions?: string[];
  typeSummary?: string;
  pmRole?: PasswordManagerRole;
  heuristicMatches: HeuristicMatch[];
  fillAttempts: FieldFillAttempt[];
  jsModifications: JsModification[];
  sources: LogSourceKind[];
  rawLogIds: string[];
}

export interface FormAbortEvent {
  message: string;
  detail: string;
  rawLogId: string;
}

export interface FormFillEvent {
  fillingProduct?: string;
  isRefill: boolean;
  rawLogId: string;
}

export interface FormSubmissionEvent {
  kind:
    | 'submitted'
    | 'import-failed'
    | 'import-ok'
    | 'card-upload-disabled'
    | 'card-upload-not-offered'
    | 'card-upload-offered'
    | 'pm-decision'
    | 'suggestion-suppressed';
  detail: string;
  rawLogId: string;
}

export interface PasswordManagerParseOutput {
  usernameElement?: string;
  usernameRendererId?: string;
  passwordElement?: string;
  passwordRendererId?: string;
  newPasswordElement?: string;
  newPasswordRendererId?: string;
  confirmationPasswordElement?: string;
  confirmationPasswordRendererId?: string;
  rawLogId: string;
}

export interface FormTimeline {
  id: string;
  markerIndex: number;
  markerLabel: string;
  origin: string;
  sourceFile?: string;
  pageUrl?: string;
  pageTitle?: string;
  actionUrl?: string;
  formName?: string;
  formAutocompleteAttr?: string | null;
  formRendererId?: string;
  isSyntheticUnowned: boolean;
  formSignature?: string;
  alternativeFormSignature?: string;
  structuralFormSignature?: string;
  frames: string[];
  mayRunAutofillAi?: boolean;
  sources: LogSourceKind[];
  abortReasons: FormAbortEvent[];
  fillEvents: FormFillEvent[];
  rationalizationNotes: { text: string; rawLogId: string }[];
  submissionEvents: FormSubmissionEvent[];
  pmParsingOutput?: PasswordManagerParseOutput;
  domLabels?: DomLabelSnapshot[];
  devtoolsIssues?: DevToolsFormIssue[];
  fields: FieldRecord[];
  rawLogIds: string[];
}

export interface MarkerBucket {
  index: number;
  label: string;
  forms: FormTimeline[];
}

export interface SessionModel {
  metadata: SessionMetadata;
  markers: MarkerBucket[];
  rawLogs: Record<string, RawLogEntry>;
  warnings: string[];
}

export type HtmlDocumentParser = (html: string) => Document;

export interface ParseOptions {
  fileName?: string;
  url?: string;
  parseHtml?: HtmlDocumentParser;
}

export interface RawLogFileInput {
  html: string;
  fileName?: string;
}
