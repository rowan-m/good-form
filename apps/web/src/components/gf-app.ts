import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import {
  parseInternalsSession,
  tryParseDomSnapshotJson,
  type RawLogFileInput,
  type RawLogEntry,
  type SessionModel,
} from '@good-form/parsers';
import {
  buildFieldDisplaySummaries,
  diagnoseSession,
  diffMarkers,
  formatDiagnosisJson,
  formatDiagnosisMarkdown,
  type Finding,
  type FormDiagnosis,
  type MarkerDiagnosis,
  type SessionDiagnosis,
  type Severity,
} from '@good-form/diagnostics';
import type { FormListEntry } from './gf-form-list.js';
import type { GfFixDrawer } from './gf-fix-drawer.js';
import type { InspectFormDetail, SessionIssueItem } from './gf-issue-list.js';
import type { SnapshotSubmitDetail, SnapshotSubmitResult } from './gf-snapshot-modal.js';
import { SAMPLE_EXAMPLE_FILES } from '../sample-example.js';

const SESSION_STORAGE_KEY = 'good-form:session:v1';

type ViewMode = 'issues' | 'forms' | 'diff';

interface PersistedSessionState {
  rawFiles: RawLogFileInput[];
  viewMode: ViewMode;
  markerFilter: 'all' | number;
  pageFilter: string;
  showNoise: boolean;
  selectedFormKey: string;
  diffBeforeIndex: number;
  diffAfterIndex: number;
  dismissedWarnings: string[];
}

function isEmptyDomSnapshotFile(file: RawLogFileInput): boolean {
  const parsed = tryParseDomSnapshotJson(file.html);
  if (!parsed) return false;
  return (
    parsed.forms.length === 0 &&
    (!parsed.unownedLabels || parsed.unownedLabels.length === 0) &&
    (!parsed.devtoolsIssues || parsed.devtoolsIssues.length === 0)
  );
}

function countDiagnosisFindings(diagnosis: SessionDiagnosis | undefined): number {
  if (!diagnosis) return 0;
  return (
    diagnosis.totalFindings.error + diagnosis.totalFindings.warning + diagnosis.totalFindings.info
  );
}

function severityRank(severity: Severity): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}

@customElement('gf-app')
export class GfApp extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
      min-height: 100vh;
    }

    .topbar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .brand {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }

    .brand h1 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-family: var(--font-mono);
      white-space: nowrap;
    }

    .brand-sub {
      font-size: 12px;
      color: var(--ink-muted);
    }

    .top-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .meta-chip {
      font-size: 12px;
      color: var(--ink-muted);
      background: var(--surface-subtle);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 3px 10px;
    }

    .btn {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn:hover {
      background: var(--surface-subtle);
    }

    .btn-active {
      background: var(--accent);
      color: #fff;
      border-color: var(--accent);
    }

    .btn-active:hover {
      background: var(--accent-hover);
    }

    main {
      max-width: 1320px;
      margin: 0 auto;
      padding: 24px;
    }

    @media (max-width: 520px) {
      .topbar {
        padding: 10px 14px;
      }

      main {
        padding: 14px;
      }
    }

    .landing {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
      gap: 28px;
      align-items: stretch;
      max-width: 1040px;
      margin: 24px auto 0;
    }

    .landing > * {
      min-width: 0;
    }

    @media (max-width: 820px) {
      .landing {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .guide-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 22px 24px;
      box-shadow: var(--shadow-sm);
    }

    .guide-card h2 {
      margin: 0 0 8px;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .guide-intro {
      margin: 0 0 16px;
      color: var(--ink-muted);
      font-size: 13px;
    }

    .steps {
      margin: 0;
      padding-left: 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 13px;
    }

    .steps li strong {
      color: var(--ink);
    }

    .guide-note {
      margin-top: 16px;
      padding: 10px 12px;
      background: var(--surface-subtle);
      border-radius: var(--radius-sm);
      font-size: 12px;
      color: var(--ink-muted);
    }

    .copy-url {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      vertical-align: baseline;
    }

    .copy-url code {
      background: var(--surface-subtle);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 1px 5px;
      font-size: 12px;
    }

    .copy-mini-btn {
      background: var(--surface);
      color: var(--ink-muted);
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      padding: 1px 6px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }

    .copy-mini-btn:hover {
      background: var(--surface-subtle);
      color: var(--ink);
    }

    .copy-mini-btn.copied {
      background: var(--ok-bg);
      color: var(--ok);
      border-color: var(--ok-border);
    }

    .pm-tip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      background: var(--info-bg);
      border: 1px solid var(--info-border);
      color: var(--ink);
      font-size: 12.5px;
    }

    .pm-tip-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .session-warnings {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 14px;
    }

    .session-warning {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--ink);
      font-size: 12.5px;
    }

    .status-notice {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      background: var(--ok-bg);
      border: 1px solid var(--ok-border);
      color: var(--ok);
      font-size: 12.5px;
    }

    .dismiss-btn {
      background: var(--surface);
      color: var(--ink-muted);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 3px 9px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
    }

    .dismiss-btn:hover {
      background: var(--surface-subtle);
      color: var(--ink);
    }

    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }

    .marker-pills {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .pill-btn {
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .pill-btn.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }

    .filters {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .filters select {
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 4px 8px;
      background: var(--surface);
      font-size: 12px;
    }

    .filters label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }

    .workspace {
      display: grid;
      grid-template-columns: 316px minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }

    .workspace > * {
      min-width: 0;
    }

    @media (max-width: 900px) {
      .workspace {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .detail-head {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 16px 18px;
      margin-bottom: 14px;
      box-shadow: var(--shadow-sm);
    }

    .detail-title-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .detail-head h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .detail-origin {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--ink-muted);
    }

    .lifecycle {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
      margin-top: 14px;
    }

    @media (max-width: 680px) {
      .lifecycle {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .stage-pill {
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface-subtle);
    }

    .stage-pill.state-ok {
      background: var(--ok-bg);
      border-color: var(--ok-border);
    }

    .stage-pill.state-warning {
      background: var(--warn-bg);
      border-color: var(--warn-border);
    }

    .stage-pill.state-error {
      background: var(--err-bg);
      border-color: var(--err-border);
    }

    .stage-name {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
    }

    .stage-detail {
      font-size: 12px;
      font-weight: 500;
      color: var(--ink);
      margin-top: 2px;
    }

    .form-findings {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 14px;
    }

    .form-finding-btn {
      width: 100%;
      text-align: left;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--warn-border);
      background: var(--warn-bg);
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }

    .form-finding-btn.sev-error {
      border-color: var(--err-border);
      background: var(--err-bg);
      color: var(--err);
    }

    .form-finding-btn:hover {
      filter: brightness(0.98);
    }

    .section-label {
      margin: 0 0 8px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--ink-muted);
    }

    #add-file-input {
      display: none;
    }
  `;

  @state() private rawFiles: RawLogFileInput[] = [];
  @state() private session?: SessionModel;
  @state() private diagnosis?: SessionDiagnosis;
  @state() private errorMessage = '';
  @state() private markerFilter: 'all' | number = 'all';
  @state() private pageFilter = 'all';
  @state() private showNoise = false;
  @state() private selectedFormKey = '';
  @state() private selectedFieldKey = '';
  @state() private selectedFormFindingId = '';
  @state() private viewMode: ViewMode = 'issues';
  @state() private diffBeforeIndex = 0;
  @state() private diffAfterIndex = 1;
  @state() private copiedMd = false;
  @state() private copiedUrl = '';
  @state() private snapshotModalOpen = false;
  @state() private snapshotResult: SnapshotSubmitResult | null = null;
  @state() private statusNotice = '';
  @state() private dismissedWarnings: string[] = [];
  private statePersisted = true;

  private readonly handleBeforeUnload = (e: BeforeUnloadEvent): void => {
    if (this.diagnosis && !this.statePersisted) {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('beforeunload', this.handleBeforeUnload);
    this.restoreSessionState();
  }

  override disconnectedCallback(): void {
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    super.disconnectedCallback();
  }

  private persistSessionState(): void {
    if (typeof sessionStorage === 'undefined') {
      this.statePersisted = false;
      return;
    }
    if (this.rawFiles.length === 0) {
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors in restricted browsing contexts.
      }
      this.statePersisted = true;
      return;
    }
    const payload: PersistedSessionState = {
      rawFiles: this.rawFiles,
      viewMode: this.viewMode,
      markerFilter: this.markerFilter,
      pageFilter: this.pageFilter,
      showNoise: this.showNoise,
      selectedFormKey: this.selectedFormKey,
      diffBeforeIndex: this.diffBeforeIndex,
      diffAfterIndex: this.diffAfterIndex,
      dismissedWarnings: this.dismissedWarnings,
    };
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
      this.statePersisted = true;
    } catch {
      // Large exports can exceed sessionStorage quota; fall back to beforeunload warning.
      this.statePersisted = false;
    }
  }

  private restoreSessionState(): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<PersistedSessionState>;
      if (!Array.isArray(saved.rawFiles) || saved.rawFiles.length === 0) return;

      const session = parseInternalsSession(saved.rawFiles);
      const diagnosis = diagnoseSession(session);
      this.rawFiles = saved.rawFiles;
      this.session = session;
      this.diagnosis = diagnosis;
      this.markerFilter =
        saved.markerFilter === 'all' || typeof saved.markerFilter === 'number'
          ? saved.markerFilter
          : 'all';
      this.pageFilter = typeof saved.pageFilter === 'string' ? saved.pageFilter : 'all';
      this.showNoise = Boolean(saved.showNoise);
      this.dismissedWarnings = Array.isArray(saved.dismissedWarnings)
        ? saved.dismissedWarnings.filter((w): w is string => typeof w === 'string')
        : [];
      if (diagnosis.markers.length >= 2) {
        this.diffBeforeIndex =
          typeof saved.diffBeforeIndex === 'number'
            ? saved.diffBeforeIndex
            : diagnosis.markers[0]!.index;
        this.diffAfterIndex =
          typeof saved.diffAfterIndex === 'number'
            ? saved.diffAfterIndex
            : diagnosis.markers[diagnosis.markers.length - 1]!.index;
      }
      if (
        saved.viewMode === 'forms' ||
        (saved.viewMode === 'diff' && diagnosis.markers.length >= 2)
      ) {
        this.viewMode = saved.viewMode;
      } else {
        this.viewMode = 'issues';
      }
      this.selectedFormKey = typeof saved.selectedFormKey === 'string' ? saved.selectedFormKey : '';
      this.ensureSelectedForm();
      this.statePersisted = true;
    } catch {
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
  }

  private loadFiles(incoming: RawLogFileInput[], append = false): boolean {
    this.errorMessage = '';
    const incomingHasValidDom = incoming.some(
      (f) => tryParseDomSnapshotJson(f.html) !== null && !isEmptyDomSnapshotFile(f),
    );
    const baseFiles =
      append && incomingHasValidDom
        ? this.rawFiles.filter((f) => !isEmptyDomSnapshotFile(f))
        : this.rawFiles;
    const nextFiles = append ? [...baseFiles, ...incoming] : incoming;
    try {
      const session = parseInternalsSession(nextFiles);
      const diagnosis = diagnoseSession(session);
      this.rawFiles = nextFiles;
      this.session = session;
      this.diagnosis = diagnosis;
      this.markerFilter = 'all';
      this.pageFilter = 'all';
      this.viewMode = 'issues';
      this.selectedFieldKey = '';
      this.selectedFormFindingId = '';
      if (!append) {
        this.dismissedWarnings = [];
        this.statusNotice = '';
      }
      if (diagnosis.markers.length >= 2) {
        this.diffBeforeIndex = diagnosis.markers[0]!.index;
        this.diffAfterIndex = diagnosis.markers[diagnosis.markers.length - 1]!.index;
      }
      this.ensureSelectedForm();
      this.persistSessionState();
      return true;
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  private getFilteredMarkers(): MarkerDiagnosis[] {
    if (!this.diagnosis) return [];
    if (this.markerFilter === 'all') return this.diagnosis.markers;
    return this.diagnosis.markers.filter((m) => m.index === this.markerFilter);
  }

  private getActiveFormEntries(): FormListEntry[] {
    if (!this.diagnosis) return [];
    const showMarkerTag = this.diagnosis.markers.length > 1 && this.markerFilter === 'all';
    const entries: FormListEntry[] = [];
    for (const marker of this.getFilteredMarkers()) {
      for (const fd of marker.forms) {
        if (!this.showNoise && fd.isBackgroundNoise) continue;
        if (this.pageFilter !== 'all' && fd.pageLabel !== this.pageFilter) continue;
        entries.push({
          key: `${marker.index}::${fd.form.id}`,
          diagnosis: fd,
          markerLabel: showMarkerTag ? marker.label : undefined,
        });
      }
    }
    entries.sort((a, b) => {
      if (b.diagnosis.counts.error !== a.diagnosis.counts.error) {
        return b.diagnosis.counts.error - a.diagnosis.counts.error;
      }
      if (b.diagnosis.counts.warning !== a.diagnosis.counts.warning) {
        return b.diagnosis.counts.warning - a.diagnosis.counts.warning;
      }
      return b.diagnosis.counts.info - a.diagnosis.counts.info;
    });
    return entries;
  }

  private getActiveIssueItems(entries: FormListEntry[]): SessionIssueItem[] {
    if (!this.diagnosis) return [];
    const markerLookup = new Map<number, string>();
    for (const marker of this.diagnosis.markers) {
      markerLookup.set(marker.index, marker.label);
    }
    const items: SessionIssueItem[] = [];
    for (const entry of entries) {
      const markerIndex = Number(entry.key.split('::')[0] ?? 0);
      const markerLabel = markerLookup.get(markerIndex) ?? 'Initial capture';
      for (const finding of entry.diagnosis.findings) {
        items.push({
          formKey: entry.key,
          formName: entry.diagnosis.displayName,
          pageLabel: entry.diagnosis.pageLabel,
          pageTitle: entry.diagnosis.form.pageTitle,
          markerIndex,
          markerLabel,
          finding,
          rawEntries: this.resolveRawEntries(finding.rawLogIds),
        });
      }
    }
    items.sort((a, b) => {
      const sevDiff = severityRank(a.finding.severity) - severityRank(b.finding.severity);
      if (sevDiff !== 0) return sevDiff;
      return a.markerIndex - b.markerIndex;
    });
    return items;
  }

  private getHiddenNoiseCount(): number {
    let count = 0;
    for (const marker of this.getFilteredMarkers()) {
      for (const fd of marker.forms) {
        if (fd.isBackgroundNoise) count += 1;
      }
    }
    return count;
  }

  private getPageLabels(): string[] {
    if (!this.diagnosis) return [];
    const set = new Set<string>();
    for (const m of this.diagnosis.markers) {
      for (const f of m.forms) {
        if (f.pageLabel) set.add(f.pageLabel);
      }
    }
    return Array.from(set).sort();
  }

  private ensureSelectedForm(): void {
    const entries = this.getActiveFormEntries();
    if (!entries.some((e) => e.key === this.selectedFormKey)) {
      this.selectedFormKey = entries[0]?.key ?? '';
      this.selectedFieldKey = '';
      this.selectedFormFindingId = '';
    }
  }

  private async copyMarkdown(): Promise<void> {
    if (!this.diagnosis) return;
    const diff = this.computeActiveDiff();
    const md = formatDiagnosisMarkdown(this.diagnosis, {
      includeNoise: this.showNoise,
      markerIndex: this.markerFilter === 'all' ? undefined : this.markerFilter,
      diff: this.viewMode === 'diff' ? diff : undefined,
    });
    try {
      await navigator.clipboard.writeText(md);
      this.copiedMd = true;
      setTimeout(() => {
        this.copiedMd = false;
      }, 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  private downloadJson(): void {
    if (!this.diagnosis) return;
    const diff = this.viewMode === 'diff' ? this.computeActiveDiff() : undefined;
    const json = formatDiagnosisJson(this.diagnosis, diff);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'good-form-diagnosis.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  private computeActiveDiff() {
    if (!this.diagnosis || this.diagnosis.markers.length < 2) return undefined;
    const before = this.diagnosis.markers.find((m) => m.index === this.diffBeforeIndex);
    const after = this.diagnosis.markers.find((m) => m.index === this.diffAfterIndex);
    if (!before || !after) return undefined;
    return diffMarkers(before, after);
  }

  private resolveRawEntries(ids: string[]): RawLogEntry[] {
    if (!this.session) return [];
    const seen = new Set<string>();
    const out: RawLogEntry[] = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = this.session.rawLogs[id];
      if (entry) out.push(entry);
    }
    return out;
  }

  private reset(): void {
    this.rawFiles = [];
    this.session = undefined;
    this.diagnosis = undefined;
    this.errorMessage = '';
    this.statusNotice = '';
    this.dismissedWarnings = [];
    this.snapshotResult = null;
    this.markerFilter = 'all';
    this.pageFilter = 'all';
    this.selectedFormKey = '';
    this.selectedFieldKey = '';
    this.selectedFormFindingId = '';
    this.persistSessionState();
  }

  private dismissWarning(warning: string): void {
    if (!this.dismissedWarnings.includes(warning)) {
      this.dismissedWarnings = [...this.dismissedWarnings, warning];
      this.persistSessionState();
    }
  }

  private onSnapshotSubmitted(detail: SnapshotSubmitDetail): void {
    const hadSession = Boolean(this.diagnosis);
    const beforeCount = countDiagnosisFindings(this.diagnosis);
    const ok = this.loadFiles([detail.fileInput], hadSession);
    if (!ok) {
      this.snapshotResult = {
        kind: 'error',
        headline: 'Could not add DOM snapshot',
        detail: this.errorMessage || 'Failed to parse the pasted DOM snapshot JSON.',
      };
      return;
    }

    const afterCount = countDiagnosisFindings(this.diagnosis);
    const delta = afterCount - beforeCount;
    const formPlural = detail.formCount === 1 ? 'form' : 'forms';
    const fieldPlural = detail.fieldCount === 1 ? 'field' : 'fields';
    const fromSuffix = detail.url ? ` from ${detail.url}` : '';
    const findingsPlural = afterCount === 1 ? 'finding' : 'findings';

    let deltaSummary = `Found ${afterCount} ${findingsPlural}.`;
    if (hadSession) {
      if (delta > 0) {
        const deltaPlural = delta === 1 ? 'finding' : 'findings';
        deltaSummary = `Added ${delta} new ${deltaPlural} (${afterCount} total).`;
      } else {
        deltaSummary = `No new findings added (${afterCount} total, matched against your existing log).`;
      }
    }

    const summaryText = `Captured ${detail.formCount} ${formPlural} (${detail.fieldCount} ${fieldPlural})${fromSuffix}. ${deltaSummary}`;
    const headline = hadSession ? 'DOM snapshot added to session' : 'DOM snapshot analysed';
    this.snapshotResult = {
      kind: 'success',
      headline,
      detail: summaryText,
    };
    this.statusNotice = `${headline}: ${summaryText}`;
  }

  private onAddFileChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;
    const beforeCount = countDiagnosisFindings(this.diagnosis);
    void Promise.all(
      Array.from(files).map(async (f) => ({ fileName: f.name, html: await f.text() })),
    ).then((loaded) => {
      const ok = this.loadFiles(loaded, true);
      if (ok) {
        const afterCount = countDiagnosisFindings(this.diagnosis);
        const delta = afterCount - beforeCount;
        const names = loaded.map((f) => f.fileName).join(', ');
        const deltaPart = delta > 0 ? `+${delta} new` : '0 new';
        this.statusNotice = `Added ${names} (${deltaPart}, ${afterCount} total findings).`;
      }
    });
    input.value = '';
  }

  private formatSourceChip(source: string): string {
    if (source === 'autofill-internals') return 'Autofill';
    if (source === 'password-manager-internals') return 'Passwords';
    return 'DOM';
  }

  private formatChromeVersion(version: string): string {
    const trimmed = version.trim();
    if (!trimmed.endsWith(')')) return trimmed;
    const openIdx = trimmed.lastIndexOf('(');
    return openIdx >= 0 ? trimmed.slice(0, openIdx).trimEnd() : trimmed;
  }

  private async copyTextUrl(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.copiedUrl = url;
      setTimeout(() => {
        if (this.copiedUrl === url) this.copiedUrl = '';
      }, 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  private renderCopyableChromeUrl(url: string) {
    const isCopied = this.copiedUrl === url;
    return html`
      <span class="copy-url">
        <code>${url}</code>
        <button
          type="button"
          class="copy-mini-btn ${isCopied ? 'copied' : ''}"
          aria-label=${`Copy ${url}`}
          @click=${() => this.copyTextUrl(url)}
        >
          ${isCopied ? 'Copied' : 'Copy'}
        </button>
      </span>
    `;
  }

  private looksLikePasswordForm(fd: FormDiagnosis): boolean {
    if (fd.form.pmParsingOutput) return true;
    const formNameText = fd.form.formName ?? '';
    if (/\b(login|sign[\s_-]*in|sign[\s_-]*up|password|auth)\b/i.test(formNameText)) {
      return true;
    }
    return fd.form.fields.some((f) => {
      if (f.inputType === 'password') return true;
      if (
        f.autocompleteAttr &&
        /\b(current-password|new-password|username)\b/i.test(f.autocompleteAttr)
      ) {
        return true;
      }
      return /\bpassword\b/i.test(`${f.name} ${f.label}`);
    });
  }

  private renderPasswordLogTip(diagnosis: SessionDiagnosis, forms: FormDiagnosis[]) {
    if (
      !diagnosis.metadata.sources.includes('autofill-internals') ||
      diagnosis.metadata.sources.includes('password-manager-internals')
    ) {
      return null;
    }
    if (!forms.some((f) => this.looksLikePasswordForm(f))) return null;
    return html`
      <div class="pm-tip" role="note">
        <span>
          <strong>Sign-in / password tip:</strong> Pair a
          ${this.renderCopyableChromeUrl('chrome://password-manager-internals')} log to see how
          Chrome Password Manager matched the username and password fields and whether saving was
          offered.
        </span>
        <div class="pm-tip-actions">
          <button
            type="button"
            class="btn"
            @click=${() => this.renderRoot.querySelector<HTMLInputElement>('#add-file-input')?.click()}
          >
            + Add log file
          </button>
        </div>
      </div>
    `;
  }

  private revealFixDrawer(): void {
    void this.updateComplete.then(async () => {
      const drawer = this.renderRoot.querySelector<GfFixDrawer>('gf-fix-drawer');
      if (!drawer) return;
      await drawer.updateComplete;
      drawer.focusAndReveal();
    });
  }

  private renderTopActions(diagnosis: SessionDiagnosis | undefined) {
    if (!diagnosis) {
      return html`
        <span class="meta-chip">100% local · nothing uploaded</span>
        <button
          type="button"
          class="btn"
          @click=${() => {
            this.snapshotModalOpen = true;
          }}
        >
          DOM snapshot…
        </button>
      `;
    }
    const versionBadge = diagnosis.metadata.chromeVersion
      ? html`<span class="meta-chip"
          >Chrome ${this.formatChromeVersion(diagnosis.metadata.chromeVersion)}</span
        >`
      : null;
    const sourcesLabel = diagnosis.metadata.sources
      .map((s) => this.formatSourceChip(s))
      .join(' + ');

    return html`
      ${versionBadge}
      <span class="meta-chip">${sourcesLabel}</span>
      <input
        id="add-file-input"
        name="add-file-input"
        type="file"
        accept=".html,.htm,.json,text/html,application/json"
        multiple
        @change=${this.onAddFileChange}
      />
      <button
        type="button"
        class="btn"
        @click=${() => {
          this.snapshotModalOpen = true;
        }}
      >
        + DOM snapshot
      </button>
      <button
        type="button"
        class="btn"
        @click=${() => this.renderRoot.querySelector<HTMLInputElement>('#add-file-input')?.click()}
      >
        + Add log file
      </button>
      <button type="button" class="btn" @click=${this.copyMarkdown}>
        ${this.copiedMd ? 'Copied Markdown' : 'Copy Markdown'}
      </button>
      <button type="button" class="btn" @click=${this.downloadJson}>Download JSON</button>
      <button type="button" class="btn" @click=${this.reset}>Reset</button>
    `;
  }

  private renderLanding() {
    return html`
      <section class="landing">
        <div class="guide-card">
          <h2>Capture a Chrome internals log</h2>
          <p class="guide-intro">
            Chrome only records autofill and password events while the internals tab is open.
          </p>
          <ol class="steps">
            <li>
              <strong>Open the internals tab first</strong> in a normal Chrome window:
              ${this.renderCopyableChromeUrl('chrome://autofill-internals')} (addresses, cards,
              OTPs) or ${this.renderCopyableChromeUrl('chrome://password-manager-internals')}
              (passwords). Keep <em>Display PII</em> unchecked.
            </li>
            <li>
              <strong>Use your form in another tab</strong>: open the page, trigger autofill (or
              open Chrome DevTools → <em>More tools (⋮)</em> → <em>Autofill</em> → tick
              <em>Show test addresses</em>), and submit.
            </li>
            <li>
              <strong>Click Download Log</strong> and drop the <code>.html</code> file here to see
              all issues immediately.
            </li>
          </ol>
          <div class="guide-note">
            Need to check broken <code>&lt;label&gt;</code>s, missing <code>name</code> attributes,
            or SPA modals? Open the
            <button
              type="button"
              class="btn"
              style="margin: 0 4px; padding: 2px 8px; font-size: 11px;"
              @click=${() => {
                this.snapshotModalOpen = true;
              }}
            >
              DOM snapshot modal
            </button>
            to inspect, copy, and paste a live DOM snapshot on its own or paired with a log.
            (Optional: use <em>Add Marker</em> in Chrome to filter or compare multiple runs.)
          </div>
        </div>

        <gf-drop-zone
          .errorMessage=${this.errorMessage}
          @logs-loaded=${(e: CustomEvent<RawLogFileInput[]>) => this.loadFiles(e.detail)}
          @load-sample=${() => this.loadFiles(SAMPLE_EXAMPLE_FILES)}
        ></gf-drop-zone>
      </section>
    `;
  }

  private onMarkerFilterChange(e: Event): void {
    const val = (e.target as HTMLSelectElement).value;
    this.markerFilter = val === 'all' ? 'all' : Number(val);
    this.ensureSelectedForm();
    this.persistSessionState();
  }

  private renderInspectFilters(diagnosis: SessionDiagnosis) {
    if (this.viewMode === 'diff') return null;

    const markerSelector =
      diagnosis.markers.length > 1
        ? html`
            <label>
              Marker:
              <select
                id="marker-filter"
                name="marker-filter"
                .value=${String(this.markerFilter)}
                @change=${this.onMarkerFilterChange}
              >
                <option value="all">All markers</option>
                ${diagnosis.markers.map(
                  (m) => html`<option value=${String(m.index)}>${m.label}</option>`,
                )}
              </select>
            </label>
          `
        : null;

    const pageLabels = this.getPageLabels();
    const pageSelector =
      pageLabels.length > 1
        ? html`
            <label>
              Page / file:
              <select
                id="page-filter"
                name="page-filter"
                .value=${this.pageFilter}
                @change=${(e: Event) => {
                  this.pageFilter = (e.target as HTMLSelectElement).value;
                  this.ensureSelectedForm();
                  this.persistSessionState();
                }}
              >
                <option value="all">${`All pages (${pageLabels.length})`}</option>
                ${pageLabels.map((p) => html`<option value=${p}>${p}</option>`)}
              </select>
            </label>
          `
        : null;

    const hiddenNoiseCount = this.getHiddenNoiseCount();
    const noiseToggle =
      hiddenNoiseCount > 0 || this.showNoise
        ? html`
            <label>
              <input
                id="show-noise-toggle"
                name="show-noise-toggle"
                type="checkbox"
                .checked=${this.showNoise}
                @change=${(e: Event) => {
                  this.showNoise = (e.target as HTMLInputElement).checked;
                  this.ensureSelectedForm();
                  this.persistSessionState();
                }}
              />
              Show ignored / empty forms (${hiddenNoiseCount})
            </label>
          `
        : null;

    return html` <div class="filters">${markerSelector} ${pageSelector} ${noiseToggle}</div> `;
  }

  private onTabListKeyDown(e: KeyboardEvent, hasDiff: boolean): void {
    const order: ViewMode[] = hasDiff ? ['issues', 'forms', 'diff'] : ['issues', 'forms'];
    let nextIdx: number;
    const currentIdx = Math.max(0, order.indexOf(this.viewMode));
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % order.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;
    else return;

    e.preventDefault();
    const nextMode = order.at(nextIdx);
    if (!nextMode) return;
    this.viewMode = nextMode;
    if (nextMode === 'forms') this.ensureSelectedForm();
    this.persistSessionState();
    void this.updateComplete.then(() => {
      this.renderRoot.querySelector<HTMLButtonElement>(`#tab-${nextMode}`)?.focus();
    });
  }

  private renderToolbar(diagnosis: SessionDiagnosis, issueCount: number, formCount: number) {
    const hasDiff = diagnosis.markers.length >= 2;
    const isDiffTab = this.viewMode === 'diff';
    const compareBtnClass = isDiffTab ? 'pill-btn active' : 'pill-btn';
    const diffAriaSelected = isDiffTab ? 'true' : 'false';
    const diffTabIndex = isDiffTab ? '0' : '-1';
    const compareBtn = hasDiff
      ? html`
          <button
            id="tab-diff"
            type="button"
            role="tab"
            aria-selected=${diffAriaSelected}
            aria-controls="panel-diff"
            tabindex=${diffTabIndex}
            class=${compareBtnClass}
            @click=${() => {
              this.viewMode = 'diff';
              this.persistSessionState();
            }}
          >
            Compare markers
          </button>
        `
      : null;

    return html`
      <div class="toolbar">
        <div
          class="marker-pills"
          role="tablist"
          aria-label="Diagnosis views"
          @keydown=${(e: KeyboardEvent) => this.onTabListKeyDown(e, hasDiff)}
        >
          <button
            id="tab-issues"
            type="button"
            role="tab"
            aria-selected=${this.viewMode === 'issues' ? 'true' : 'false'}
            aria-controls="panel-issues"
            tabindex=${this.viewMode === 'issues' ? '0' : '-1'}
            class="pill-btn ${this.viewMode === 'issues' ? 'active' : ''}"
            @click=${() => {
              this.viewMode = 'issues';
              this.persistSessionState();
            }}
          >
            All issues (${issueCount})
          </button>
          <button
            id="tab-forms"
            type="button"
            role="tab"
            aria-selected=${this.viewMode === 'forms' ? 'true' : 'false'}
            aria-controls="panel-forms"
            tabindex=${this.viewMode === 'forms' ? '0' : '-1'}
            class="pill-btn ${this.viewMode === 'forms' ? 'active' : ''}"
            @click=${() => {
              this.viewMode = 'forms';
              this.ensureSelectedForm();
              this.persistSessionState();
            }}
          >
            By form (${formCount})
          </button>
          ${compareBtn}
        </div>

        ${this.renderInspectFilters(diagnosis)}
      </div>
    `;
  }

  private renderDrawer(
    selectedForm: FormDiagnosis,
    selectedFieldRow: ReturnType<typeof buildFieldDisplaySummaries>[number] | undefined,
    selectedFormFinding: Finding | undefined,
  ) {
    if (!selectedFieldRow && !selectedFormFinding) return null;

    const drawerFindings: Finding[] = selectedFieldRow
      ? selectedFieldRow.findings
      : [selectedFormFinding!];
    const drawerRawIds = selectedFieldRow
      ? [
          ...selectedFieldRow.findings.flatMap((f) => f.rawLogIds),
          ...selectedFieldRow.field.rawLogIds,
        ].slice(0, 6)
      : selectedFormFinding!.rawLogIds;
    const heading = selectedFieldRow
      ? selectedFieldRow.field.label || selectedFieldRow.field.name || 'Selected field'
      : selectedFormFinding!.title;
    const rawSection = selectedFieldRow?.field.section;
    const readableSection = rawSection && !/_\d+_\d+$/.test(rawSection) ? rawSection : undefined;
    const subheading = selectedFieldRow
      ? [
          selectedFieldRow.field.name ? `name="${selectedFieldRow.field.name}"` : null,
          selectedFieldRow.field.inputType ? `type="${selectedFieldRow.field.inputType}"` : null,
          readableSection ? `section="${readableSection}"` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : `Form-level issue · ${selectedForm.displayName}`;

    return html`
      <gf-fix-drawer
        .heading=${heading}
        .subheading=${subheading}
        .field=${selectedFieldRow?.field}
        .findings=${drawerFindings}
        .rawEntries=${this.resolveRawEntries(drawerRawIds)}
        @close-drawer=${() => {
          this.selectedFieldKey = '';
          this.selectedFormFindingId = '';
        }}
      ></gf-fix-drawer>
    `;
  }

  private renderSelectedForm(diagnosis: SessionDiagnosis, selectedForm: FormDiagnosis | undefined) {
    if (!selectedForm) {
      return html`<div class="detail-head">Select a form on the left to inspect it.</div>`;
    }

    const fieldRows = buildFieldDisplaySummaries(selectedForm);
    const formWideFindings = selectedForm.findings.filter((f) => !f.fieldKey);
    const selectedFieldRow = fieldRows.find((r) => r.field.key === this.selectedFieldKey);
    const selectedFormFinding = formWideFindings.find((f) => f.id === this.selectedFormFindingId);

    const formWideSection =
      formWideFindings.length > 0
        ? html`
            <div class="form-findings">
              ${formWideFindings.map(
                (f) => html`
                  <button
                    type="button"
                    class="form-finding-btn sev-${f.severity}"
                    @click=${() => {
                      this.selectedFieldKey = '';
                      this.selectedFormFindingId = f.id;
                      this.revealFixDrawer();
                    }}
                  >
                    <span><strong>${f.severity.toUpperCase()}:</strong> ${f.title}</span>
                    <span>Inspect fix →</span>
                  </button>
                `,
              )}
            </div>
          `
        : null;

    const detailLocation = selectedForm.form.pageTitle
      ? `${selectedForm.pageLabel} · ${selectedForm.form.pageTitle}`
      : selectedForm.pageLabel;

    return html`
      <div class="detail-head">
        <div class="detail-title-row">
          <h2>${selectedForm.displayName}</h2>
          <span class="detail-origin">${detailLocation}</span>
        </div>
        <div class="lifecycle">
          ${selectedForm.stages.map(
            (s) => html`
              <div class="stage-pill state-${s.state}">
                <div class="stage-name">${s.label}</div>
                <div class="stage-detail">${s.detail}</div>
              </div>
            `,
          )}
        </div>
      </div>

      ${this.renderPasswordLogTip(diagnosis, [selectedForm])} ${formWideSection}

      <p class="section-label">
        Fields (${fieldRows.length}) · click any row for root cause &amp; fix
      </p>
      <gf-field-table
        .rows=${fieldRows}
        .selectedFieldKey=${this.selectedFieldKey}
        @select-field=${(e: CustomEvent<string>) => {
          this.selectedFormFindingId = '';
          this.selectedFieldKey = e.detail;
          this.revealFixDrawer();
        }}
      ></gf-field-table>

      ${this.renderDrawer(selectedForm, selectedFieldRow, selectedFormFinding)}
    `;
  }

  private onInspectForm(detail: InspectFormDetail): void {
    this.viewMode = 'forms';
    this.selectedFormKey = detail.formKey;
    this.selectedFieldKey = detail.fieldKey ?? '';
    this.selectedFormFindingId = detail.findingId ?? '';
    this.persistSessionState();
    if (detail.fieldKey || detail.findingId) {
      this.revealFixDrawer();
    }
  }

  private renderDiagnosisBody(
    diagnosis: SessionDiagnosis,
    formEntries: FormListEntry[],
    issueItems: SessionIssueItem[],
  ) {
    if (this.viewMode === 'diff') {
      return html`
        <div role="tabpanel" id="panel-diff" aria-labelledby="tab-diff">
          <gf-marker-diff
            .markers=${diagnosis.markers}
            .beforeIndex=${this.diffBeforeIndex}
            .afterIndex=${this.diffAfterIndex}
            .diff=${this.computeActiveDiff()}
            @diff-markers-change=${(e: CustomEvent<{ before: number; after: number }>) => {
              this.diffBeforeIndex = e.detail.before;
              this.diffAfterIndex = e.detail.after;
              this.persistSessionState();
            }}
          ></gf-marker-diff>
        </div>
      `;
    }

    if (this.viewMode === 'issues') {
      return html`
        <div role="tabpanel" id="panel-issues" aria-labelledby="tab-issues">
          ${this.renderPasswordLogTip(
            diagnosis,
            formEntries.map((e) => e.diagnosis),
          )}
          <gf-issue-list
            .items=${issueItems}
            .showMarkerBadge=${diagnosis.markers.length > 1 && this.markerFilter === 'all'}
            .totalForms=${formEntries.length}
            @inspect-form=${(e: CustomEvent<InspectFormDetail>) => this.onInspectForm(e.detail)}
            @browse-forms=${() => {
              this.viewMode = 'forms';
              this.ensureSelectedForm();
              this.persistSessionState();
            }}
          ></gf-issue-list>
        </div>
      `;
    }

    const selectedEntry = formEntries.find((entry) => entry.key === this.selectedFormKey);

    return html`
      <div role="tabpanel" id="panel-forms" aria-labelledby="tab-forms">
        <div class="workspace">
          <aside>
            <p class="section-label">Forms (${formEntries.length})</p>
            <gf-form-list
              .forms=${formEntries}
              .selectedFormKey=${this.selectedFormKey}
              @select-form=${(e: CustomEvent<string>) => {
                this.selectedFormKey = e.detail;
                this.selectedFieldKey = '';
                this.selectedFormFindingId = '';
                this.persistSessionState();
              }}
            ></gf-form-list>
          </aside>

          <section aria-label="Form diagnosis">
            ${this.renderSelectedForm(diagnosis, selectedEntry?.diagnosis)}
          </section>
        </div>
      </div>
    `;
  }

  private renderMain(diagnosis: SessionDiagnosis | undefined) {
    if (!diagnosis) return this.renderLanding();
    const formEntries = this.getActiveFormEntries();
    const issueItems = this.getActiveIssueItems(formEntries);
    const visibleWarnings = diagnosis.warnings.filter((w) => !this.dismissedWarnings.includes(w));
    const statusBanner = this.statusNotice
      ? html`
          <div class="status-notice" role="status">
            <span>${this.statusNotice}</span>
            <button
              type="button"
              class="dismiss-btn"
              aria-label="Dismiss status message"
              @click=${() => {
                this.statusNotice = '';
              }}
            >
              Dismiss
            </button>
          </div>
        `
      : null;
    const warningsBanner =
      visibleWarnings.length > 0
        ? html`
            <div class="session-warnings" role="status">
              ${visibleWarnings.map(
                (w) => html`
                  <div class="session-warning">
                    <span><strong>Warning:</strong> ${w}</span>
                    <button
                      type="button"
                      class="dismiss-btn"
                      aria-label="Dismiss warning"
                      @click=${() => this.dismissWarning(w)}
                    >
                      Dismiss
                    </button>
                  </div>
                `,
              )}
            </div>
          `
        : null;
    return html`
      ${this.renderToolbar(diagnosis, issueItems.length, formEntries.length)} ${statusBanner}
      ${warningsBanner} ${this.renderDiagnosisBody(diagnosis, formEntries, issueItems)}
    `;
  }

  render() {
    const diagnosis = this.diagnosis;

    return html`
      <header class="topbar">
        <div class="brand">
          <h1>good-form</h1>
          ${
            !diagnosis
              ? html`<span class="brand-sub"
                  >Chrome Autofill &amp; Password Manager log analyser</span
                >`
              : null
          }
        </div>

        <div class="top-actions">${this.renderTopActions(diagnosis)}</div>
      </header>

      <main>${this.renderMain(diagnosis)}</main>

      <gf-snapshot-modal
        .open=${this.snapshotModalOpen}
        .hasActiveSession=${Boolean(diagnosis)}
        .result=${this.snapshotResult}
        @close-modal=${() => {
          this.snapshotModalOpen = false;
          this.snapshotResult = null;
        }}
        @clear-result=${() => {
          this.snapshotResult = null;
        }}
        @snapshot-submitted=${(e: CustomEvent<SnapshotSubmitDetail>) =>
          this.onSnapshotSubmitted(e.detail)}
      ></gf-snapshot-modal>
    `;
  }
}
