export * from './types.js';
export {
  buildFieldDisplaySummaries,
  diagnoseSession,
  filterDiagnosis,
  inferExpectedAutocompleteFromDom,
  isBackgroundNoiseForm,
  isUnstableGeneratedId,
  validateAutocompleteValue,
} from './rules.js';
export { diffMarkers } from './diff.js';
export { formatDiagnosisJson, formatDiagnosisMarkdown } from './format.js';
export { buildFindingDiffSpans, type CodeSpan, type FindingDiffView } from './highlight.js';
