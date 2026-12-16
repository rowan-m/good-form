import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import {
  DOM_SNAPSHOT_COLLECTOR_SCRIPT,
  parseInternalsSession,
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
  type SessionDiagnosis,
} from '@good-form/diagnostics';

@customElement('gf-app')
export class GfApp extends LitElement {
  static styles = css`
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

    .landing {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
      gap: 28px;
      align-items: stretch;
      max-width: 1040px;
      margin: 24px auto 0;
    }

    @media (max-width: 820px) {
      .landing {
        grid-template-columns: 1fr;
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

    @media (max-width: 900px) {
      .workspace {
        grid-template-columns: 1fr;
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
  @state() private activeMarkerIndex = 0;
  @state() private originFilter = 'all';
  @state() private showNoise = false;
  @state() private selectedFormId = '';
  @state() private selectedFieldKey = '';
  @state() private selectedFormFindingId = '';
  @state() private viewMode: 'inspect' | 'diff' = 'inspect';
  @state() private diffBeforeIndex = 0;
  @state() private diffAfterIndex = 1;
  @state() private copiedMd = false;

  private loadFiles(incoming: RawLogFileInput[], append = false): void {
    this.errorMessage = '';
    const nextFiles = append ? [...this.rawFiles, ...incoming] : incoming;
    try {
      const session = parseInternalsSession(nextFiles);
      const diagnosis = diagnoseSession(session);
      this.rawFiles = nextFiles;
      this.session = session;
      this.diagnosis = diagnosis;
      this.activeMarkerIndex = diagnosis.markers[0]?.index ?? 0;
      this.originFilter = 'all';
      this.viewMode = 'inspect';
      this.selectedFieldKey = '';
      this.selectedFormFindingId = '';
      if (diagnosis.markers.length >= 2) {
        this.diffBeforeIndex = diagnosis.markers[0]!.index;
        this.diffAfterIndex = diagnosis.markers[diagnosis.markers.length - 1]!.index;
      }
      this.ensureSelectedForm();
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : String(err);
    }
  }

  private getActiveForms(): FormDiagnosis[] {
    if (!this.diagnosis) return [];
    const marker =
      this.diagnosis.markers.find((m) => m.index === this.activeMarkerIndex) ??
      this.diagnosis.markers[0];
    if (!marker) return [];
    return marker.forms.filter((fd) => {
      if (!this.showNoise && fd.isBackgroundNoise) return false;
      if (this.originFilter !== 'all' && fd.form.origin !== this.originFilter) return false;
      return true;
    });
  }

  private getHiddenNoiseCount(): number {
    if (!this.diagnosis) return 0;
    const marker =
      this.diagnosis.markers.find((m) => m.index === this.activeMarkerIndex) ??
      this.diagnosis.markers[0];
    if (!marker) return 0;
    return marker.forms.filter((fd) => fd.isBackgroundNoise).length;
  }

  private getOrigins(): string[] {
    if (!this.diagnosis) return [];
    const set = new Set<string>();
    for (const m of this.diagnosis.markers) {
      for (const f of m.forms) {
        if (f.form.origin && f.form.origin !== 'unknown') set.add(f.form.origin);
      }
    }
    return Array.from(set).sort();
  }

  private ensureSelectedForm(): void {
    const forms = this.getActiveForms();
    if (!forms.some((f) => f.form.id === this.selectedFormId)) {
      this.selectedFormId = forms[0]?.form.id ?? '';
      this.selectedFieldKey = '';
      this.selectedFormFindingId = '';
    }
  }

  private async copyMarkdown(): Promise<void> {
    if (!this.diagnosis) return;
    const diff = this.computeActiveDiff();
    const md = formatDiagnosisMarkdown(this.diagnosis, {
      includeNoise: this.showNoise,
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
    this.selectedFormId = '';
    this.selectedFieldKey = '';
    this.selectedFormFindingId = '';
  }

  private onAddFileChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;
    void Promise.all(
      Array.from(files).map(async (f) => ({ fileName: f.name, html: await f.text() })),
    ).then((loaded) => this.loadFiles(loaded, true));
    input.value = '';
  }

  render() {
    const diagnosis = this.diagnosis;
    const activeForms = this.getActiveForms();
    const selectedForm = activeForms.find((f) => f.form.id === this.selectedFormId);
    const fieldRows = selectedForm ? buildFieldDisplaySummaries(selectedForm) : [];
    const formWideFindings = selectedForm
      ? selectedForm.findings.filter((f) => !f.fieldKey)
      : [];
    const selectedFieldRow = fieldRows.find((r) => r.field.key === this.selectedFieldKey);
    const selectedFormFinding = formWideFindings.find(
      (f) => f.id === this.selectedFormFindingId,
    );

    const drawerFindings: Finding[] = selectedFieldRow
      ? selectedFieldRow.findings
      : selectedFormFinding
        ? [selectedFormFinding]
        : [];
    const drawerRawIds = selectedFieldRow
      ? [
          ...selectedFieldRow.findings.flatMap((f) => f.rawLogIds),
          ...selectedFieldRow.field.rawLogIds,
        ].slice(0, 6)
      : selectedFormFinding
        ? selectedFormFinding.rawLogIds
        : [];

    const hasDiff = (diagnosis?.markers.length ?? 0) >= 2;

    return html`
      <header class="topbar">
        <div class="brand">
          <h1>good-form</h1>
          ${!diagnosis
            ? html`<span class="brand-sub">Chrome Autofill &amp; Password Manager log analyser</span>`
            : null}
        </div>

        <div class="top-actions">
          ${diagnosis
            ? html`
                ${diagnosis.metadata.chromeVersion
                  ? html`<span class="meta-chip"
                      >Chrome ${diagnosis.metadata.chromeVersion.replace(/\s*\([^)]*\)\s*$/, '')}</span
                    >`
                  : null}
                <span class="meta-chip"
                  >${diagnosis.metadata.sources
                    .map((s) =>
                      s === 'autofill-internals'
                        ? 'Autofill'
                        : s === 'password-manager-internals'
                          ? 'Passwords'
                          : 'DOM',
                    )
                    .join(' + ')}</span
                >
                <input
                  id="add-file-input"
                  type="file"
                  accept=".html,.htm,.json,text/html,application/json"
                  multiple
                  @change=${this.onAddFileChange}
                />
                <button
                  type="button"
                  class="btn"
                  @click=${() =>
                    this.renderRoot.querySelector<HTMLInputElement>('#add-file-input')?.click()}
                >
                  + Add paired file
                </button>
                <button type="button" class="btn" @click=${this.copyMarkdown}>
                  ${this.copiedMd ? 'Copied Markdown' : 'Copy Markdown'}
                </button>
                <button type="button" class="btn" @click=${this.downloadJson}>
                  Download JSON
                </button>
                <button type="button" class="btn" @click=${this.reset}>Reset</button>
              `
            : html`<span class="meta-chip">100% client-side · PII-scrubbed exports</span>`}
        </div>
      </header>

      <main>
        ${!diagnosis
          ? html`
              <section class="landing">
                <div class="guide-card">
                  <h2>Capture a clean Chrome internals log</h2>
                  <p class="guide-intro">
                    Chrome records form parsing, classification, fill skips, and post-fill JS
                    changes only while the internals tab is open.
                  </p>
                  <ol class="steps">
                    <li>
                      <strong>Open the internals page first</strong> in a normal (non-Incognito)
                      tab: <code>chrome://autofill-internals</code> for addresses &amp; payments,
                      and/or <code>chrome://password-manager-internals</code> for sign-in &amp;
                      passwords.
                    </li>
                    <li>
                      <strong>Click Add Marker</strong> right before testing so this tool can
                      isolate your flow (and diff before vs. after fixes).
                    </li>
                    <li>
                      <strong>Reproduce the issue</strong> in another tab: load the form, trigger
                      autofill (try DevTools → Autofill → <em>Show test addresses</em>), and submit.
                    </li>
                    <li>
                      <strong>Click Download Log</strong> to save the scrubbed <code>.html</code>
                      file, then drop one or both files here.
                    </li>
                  </ol>
                  <div class="guide-note">
                    Tip: Keep <em>Display PII</em> unchecked in Chrome so personal values remain
                    stripped in the exported HTML file. To also check unlinked
                    <code>&lt;label&gt;</code>s and <code>id</code>-only fields missing
                    <code>name</code>, copy the
                    <button
                      type="button"
                      class="btn"
                      style="margin: 0 4px; padding: 2px 8px; font-size: 11px;"
                      @click=${() => {
                        void navigator.clipboard?.writeText(
                          `copy(${DOM_SNAPSHOT_COLLECTOR_SCRIPT})`,
                        );
                      }}
                    >
                      DOM snapshot snippet
                    </button>
                    and run it in DevTools Console on your form page, then paste the copied JSON
                    alongside your internals log.
                  </div>
                </div>

                <gf-drop-zone
                  .errorMessage=${this.errorMessage}
                  @logs-loaded=${(e: CustomEvent<RawLogFileInput[]>) => this.loadFiles(e.detail)}
                ></gf-drop-zone>
              </section>
            `
          : html`
              <div class="toolbar">
                <div class="marker-pills" role="tablist" aria-label="Capture markers">
                  ${diagnosis.markers.map(
                    (m) => html`
                      <button
                        type="button"
                        class="pill-btn ${this.viewMode === 'inspect' && this.activeMarkerIndex === m.index ? 'active' : ''}"
                        @click=${() => {
                          this.viewMode = 'inspect';
                          this.activeMarkerIndex = m.index;
                          this.ensureSelectedForm();
                        }}
                      >
                        ${m.label}
                      </button>
                    `,
                  )}
                  ${hasDiff
                    ? html`
                        <button
                          type="button"
                          class="btn ${this.viewMode === 'diff' ? 'btn-active' : ''}"
                          @click=${() => {
                            this.viewMode = this.viewMode === 'diff' ? 'inspect' : 'diff';
                          }}
                        >
                          Compare markers
                        </button>
                      `
                    : null}
                </div>

                ${this.viewMode === 'inspect'
                  ? html`
                      <div class="filters">
                        ${this.getOrigins().length > 1
                          ? html`
                              <label>
                                Origin:
                                <select
                                  .value=${this.originFilter}
                                  @change=${(e: Event) => {
                                    this.originFilter = (e.target as HTMLSelectElement).value;
                                    this.ensureSelectedForm();
                                  }}
                                >
                                  <option value="all">All origins</option>
                                  ${this.getOrigins().map(
                                    (o) => html`<option value=${o}>${o}</option>`,
                                  )}
                                </select>
                              </label>
                            `
                          : null}
                        <label>
                          <input
                            type="checkbox"
                            .checked=${this.showNoise}
                            @change=${(e: Event) => {
                              this.showNoise = (e.target as HTMLInputElement).checked;
                              this.ensureSelectedForm();
                            }}
                          />
                          Show ignored / empty forms (${this.getHiddenNoiseCount()})
                        </label>
                      </div>
                    `
                  : null}
              </div>

              ${this.viewMode === 'diff'
                ? html`
                    <gf-marker-diff
                      .markers=${diagnosis.markers}
                      .beforeIndex=${this.diffBeforeIndex}
                      .afterIndex=${this.diffAfterIndex}
                      .diff=${this.computeActiveDiff()}
                      @diff-markers-change=${(
                        e: CustomEvent<{ before: number; after: number }>,
                      ) => {
                        this.diffBeforeIndex = e.detail.before;
                        this.diffAfterIndex = e.detail.after;
                      }}
                    ></gf-marker-diff>
                  `
                : html`
                    <div class="workspace">
                      <aside>
                        <p class="section-label">Forms (${activeForms.length})</p>
                        <gf-form-list
                          .forms=${activeForms}
                          .selectedFormId=${this.selectedFormId}
                          @select-form=${(e: CustomEvent<string>) => {
                            this.selectedFormId = e.detail;
                            this.selectedFieldKey = '';
                            this.selectedFormFindingId = '';
                          }}
                        ></gf-form-list>
                      </aside>

                      <section aria-label="Form diagnosis">
                        ${selectedForm
                          ? html`
                              <div class="detail-head">
                                <div class="detail-title-row">
                                  <h2>${selectedForm.displayName}</h2>
                                  <span class="detail-origin">${selectedForm.form.origin}</span>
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

                              ${formWideFindings.length > 0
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
                                            }}
                                          >
                                            <span><strong>${f.severity.toUpperCase()}:</strong> ${f.title}</span>
                                            <span>Inspect fix →</span>
                                          </button>
                                        `,
                                      )}
                                    </div>
                                  `
                                : null}

                              <p class="section-label">
                                Fields (${fieldRows.length}) · click any row for root cause &amp; fix
                              </p>
                              <gf-field-table
                                .rows=${fieldRows}
                                .selectedFieldKey=${this.selectedFieldKey}
                                @select-field=${(e: CustomEvent<string>) => {
                                  this.selectedFormFindingId = '';
                                  this.selectedFieldKey = e.detail;
                                }}
                              ></gf-field-table>

                              ${selectedFieldRow || selectedFormFinding
                                ? html`
                                    <gf-fix-drawer
                                      .heading=${selectedFieldRow
                                        ? selectedFieldRow.field.label ||
                                          selectedFieldRow.field.name ||
                                          'Selected field'
                                        : selectedFormFinding!.title}
                                      .subheading=${selectedFieldRow
                                        ? [
                                            selectedFieldRow.field.name
                                              ? `name="${selectedFieldRow.field.name}"`
                                              : null,
                                            selectedFieldRow.field.inputType
                                              ? `type="${selectedFieldRow.field.inputType}"`
                                              : null,
                                            selectedFieldRow.field.section
                                              ? `section="${selectedFieldRow.field.section}"`
                                              : null,
                                          ]
                                            .filter(Boolean)
                                            .join(' · ')
                                        : `Form-level issue · ${selectedForm.displayName}`}
                                      .field=${selectedFieldRow?.field}
                                      .findings=${drawerFindings}
                                      .rawEntries=${this.resolveRawEntries(drawerRawIds)}
                                      @close-drawer=${() => {
                                        this.selectedFieldKey = '';
                                        this.selectedFormFindingId = '';
                                      }}
                                    ></gf-fix-drawer>
                                  `
                                : null}
                            `
                          : html`<div class="detail-head">Select a form on the left to inspect it.</div>`}
                      </section>
                    </div>
                  `}
            `}
      </main>
    `;
  }
}
