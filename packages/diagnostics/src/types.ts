import type { FieldRecord, FormTimeline, SessionMetadata } from '@good-form/parsers';

export type Severity = 'error' | 'warning' | 'info';
export type FindingOwner = 'site' | 'browser' | 'check';
export type LifecycleStageKey = 'parsed' | 'classified' | 'filled' | 'postFillJs' | 'saved';
export type StageState = 'ok' | 'warning' | 'error' | 'none';

export interface StageSummary {
  key: LifecycleStageKey;
  label: string;
  state: StageState;
  detail: string;
}

export interface Finding {
  id: string;
  ruleId:
    | 'aborted-form-parsing'
    | 'unowned-synthetic-form'
    | 'missing-field-name-or-id'
    | 'missing-field-name'
    | 'duplicate-field-id'
    | 'duplicate-field-signature'
    | 'unstable-field-identifier'
    | 'unlinked-label'
    | 'unlabelled-field'
    | 'missing-or-unrecognised-autocomplete'
    | 'heuristic-misfire'
    | 'gpm-autocomplete-invariants-broken'
    | 'devtools-form-issue'
    | 'field-skipped-on-fill'
    | 'js-clobbered-autofill'
    | 'save-or-import-blocked';
  stage: LifecycleStageKey;
  severity: Severity;
  owner: FindingOwner;
  formId: string;
  fieldKey?: string;
  fieldLabel?: string;
  sourceFile?: string;
  pageUrl?: string;
  selector?: string;
  line?: number;
  title: string;
  explanation: string;
  problemSummary?: string;
  fixSummary?: string;
  matchedHtml?: string;
  observedCode?: string;
  problemHighlights?: string[];
  fixHighlights?: string[];
  fixSnippet?: string;
  docUrl: string;
  docLabel: string;
  rawLogIds: string[];
}

export interface FormDiagnosis {
  form: FormTimeline;
  displayName: string;
  pageLabel: string;
  isBackgroundNoise: boolean;
  stages: StageSummary[];
  findings: Finding[];
  counts: {
    error: number;
    warning: number;
    info: number;
  };
}

export interface FlatFinding extends Finding {
  markerIndex: number;
  markerLabel: string;
  formName: string;
  pageLabel: string;
}

export interface DiagnosisFilterOptions {
  markerIndex?: number;
  includeNoise?: boolean;
  severities?: Severity[];
  owners?: FindingOwner[];
}

export interface MarkerDiagnosis {
  index: number;
  label: string;
  forms: FormDiagnosis[];
}

export interface SessionDiagnosis {
  metadata: SessionMetadata;
  markers: MarkerDiagnosis[];
  findings: FlatFinding[];
  totalFindings: {
    error: number;
    warning: number;
    info: number;
  };
  warnings: string[];
}

export interface DiffItem {
  ruleId: Finding['ruleId'];
  severity: Severity;
  formName: string;
  fieldLabel?: string;
  title: string;
}

export interface FieldTransition {
  fieldName: string;
  beforeSummary: string;
  afterSummary: string;
  improved: boolean;
}

export interface MarkerDiff {
  beforeLabel: string;
  afterLabel: string;
  beforeCounts: { error: number; warning: number; info: number };
  afterCounts: { error: number; warning: number; info: number };
  resolved: DiffItem[];
  remaining: DiffItem[];
  added: DiffItem[];
  fieldTransitions: FieldTransition[];
}

export interface FieldDisplaySummary {
  field: FieldRecord;
  findings: Finding[];
  htmlHintLabel: string;
  htmlHintOk: boolean;
  chromeGuessLabel: string;
  chromeGuessRaw?: string;
  fillOutcomeLabel: string;
  fillOutcomeState: StageState;
}
