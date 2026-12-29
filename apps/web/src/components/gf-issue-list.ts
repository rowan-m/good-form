import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { RawLogEntry } from '@good-form/parsers';
import type { Finding, Severity } from '@good-form/diagnostics';

export interface SessionIssueItem {
  formKey: string;
  formName: string;
  pageLabel: string;
  pageTitle?: string;
  markerIndex: number;
  markerLabel: string;
  finding: Finding;
  rawEntries: RawLogEntry[];
}

export interface InspectFormDetail {
  formKey: string;
  fieldKey?: string;
  findingId?: string;
}

type SeverityFilter = 'all' | Severity;

@customElement('gf-issue-list')
export class GfIssueList extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
    }

    .summary-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }

    .sev-pills {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .sev-pill {
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: 999px;
      padding: 4px 11px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .sev-pill:hover {
      background: var(--surface-subtle);
    }

    .sev-pill.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }

    .summary-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .link-btn {
      background: transparent;
      border: none;
      padding: 0;
      color: var(--accent);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .link-btn:hover {
      text-decoration: underline;
    }

    .list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 16px 18px;
      box-shadow: var(--shadow-sm);
    }

    .card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 6px;
    }

    .head-main {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .badge {
      padding: 1px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
    }

    .sev-error {
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
    }

    .sev-warning {
      background: var(--warn-bg);
      color: var(--warn);
      border: 1px solid var(--warn-border);
    }

    .sev-info {
      background: var(--info-bg);
      color: var(--info);
      border: 1px solid var(--info-border);
    }

    .owner {
      background: var(--surface-subtle);
      color: var(--ink);
      border: 1px solid var(--border);
    }

    .title {
      font-weight: 600;
      font-size: 14px;
      color: var(--ink);
    }

    .inspect-btn {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .inspect-btn:hover {
      background: var(--surface-subtle);
    }

    .context {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--ink-muted);
      margin-bottom: 10px;
    }

    .mono {
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .marker-tag {
      font-size: 11px;
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid var(--border);
      font-weight: 500;
    }

    .explanation {
      margin: 0 0 10px;
      font-size: 13px;
      color: var(--ink);
    }

    .matched-wrap {
      margin: 8px 0 10px;
    }

    .matched-label {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
      margin-bottom: 4px;
    }

    .selector-hint {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 400;
      text-transform: none;
      letter-spacing: 0;
      color: var(--ink-muted);
    }

    .matched-code {
      margin: 0;
      padding: 8px 10px;
      background: var(--surface-subtle);
      color: var(--ink);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font-size: 12px;
      overflow-x: auto;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .snippet-wrap {
      position: relative;
      margin: 8px 0 10px;
    }

    pre {
      margin: 0;
      padding: 10px 12px;
      background: #16191f;
      color: #eef2f7;
      border-radius: var(--radius-sm);
      font-size: 12px;
      overflow-x: auto;
      line-height: 1.5;
    }

    .copy-btn {
      position: absolute;
      top: 6px;
      right: 6px;
      background: rgba(255, 255, 255, 0.12);
      color: #eef2f7;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;
    }

    .copy-btn:hover {
      background: rgba(255, 255, 255, 0.22);
    }

    .doc-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: var(--accent);
      text-decoration: none;
      font-weight: 500;
    }

    .doc-link:hover {
      text-decoration: underline;
    }

    details {
      margin-top: 10px;
      border-top: 1px solid var(--border);
      padding-top: 8px;
    }

    summary {
      cursor: pointer;
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-muted);
    }

    .raw-log {
      margin-top: 8px;
      background: var(--surface-subtle);
      color: var(--ink);
      border: 1px solid var(--border);
      max-height: 200px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .empty-ok {
      background: var(--ok-bg);
      border: 1px solid var(--ok-border);
      color: var(--ok);
      border-radius: var(--radius-md);
      padding: 18px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 13px;
    }

    .empty-neutral {
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--ink-muted);
      border-radius: var(--radius-md);
      padding: 18px 20px;
      font-size: 13px;
    }
  `;

  @property({ attribute: false }) items: SessionIssueItem[] = [];
  @property({ type: Boolean }) showMarkerBadge = false;
  @property({ type: Number }) totalForms = 0;

  @state() private severityFilter: SeverityFilter = 'all';
  @state() private copiedId = '';

  private ownerLabel(owner: Finding['owner']): string {
    if (owner === 'site') return 'Site fix';
    if (owner === 'browser') return 'Browser behaviour';
    return 'Check';
  }

  private stageLabel(stage: Finding['stage']): string {
    if (stage === 'parsed') return 'Parsed';
    if (stage === 'classified') return 'Classified';
    if (stage === 'filled') return 'Filled';
    if (stage === 'postFillJs') return 'Post-fill JS';
    return 'Saved';
  }

  private async copySnippet(id: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copiedId = id;
      setTimeout(() => {
        if (this.copiedId === id) this.copiedId = '';
      }, 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  private inspectForm(item: SessionIssueItem): void {
    const detail: InspectFormDetail = {
      formKey: item.formKey,
      fieldKey: item.finding.fieldKey,
      findingId: item.finding.fieldKey ? undefined : item.finding.id,
    };
    this.dispatchEvent(
      new CustomEvent<InspectFormDetail>('inspect-form', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private browseForms(): void {
    this.dispatchEvent(new CustomEvent('browse-forms', { bubbles: true, composed: true }));
  }

  private renderMatchedHtml(finding: Finding) {
    if (!finding.matchedHtml && !finding.selector) return null;
    const locParts: string[] = [];
    if (finding.selector) locParts.push(finding.selector);
    if (finding.line !== undefined) locParts.push(`line ${finding.line}`);
    const locText = locParts.join(' · ');
    return html`
      <div class="matched-wrap">
        <div class="matched-label">
          <span>${finding.matchedHtml ? 'Matched HTML' : 'Target element'}</span>
          ${locText ? html`<span class="selector-hint">${locText}</span>` : null}
        </div>
        ${
          finding.matchedHtml
            ? html`<pre class="matched-code"><code>${finding.matchedHtml}</code></pre>`
            : null
        }
      </div>
    `;
  }

  private renderSnippet(finding: Finding) {
    if (!finding.fixSnippet) return null;
    const copyLabel = this.copiedId === finding.id ? 'Copied' : 'Copy';
    const snippet = finding.fixSnippet;
    return html`
      <div class="snippet-wrap">
        <pre><code>${snippet}</code></pre>
        <button
          type="button"
          class="copy-btn"
          @click=${() => this.copySnippet(finding.id, snippet)}
        >
          ${copyLabel}
        </button>
      </div>
    `;
  }

  private renderRawLogs(rawEntries: RawLogEntry[], matchedHtml?: string) {
    const filtered = rawEntries.filter(
      (entry) =>
        !(entry.source === 'dom-snapshot' && matchedHtml && matchedHtml.includes(entry.text)),
    );
    if (filtered.length === 0) return null;
    const allDom = filtered.every((e) => e.source === 'dom-snapshot');
    const summaryLabel = allDom
      ? `Show DOM snapshot context (${filtered.length})`
      : `Show raw Chrome log (${filtered.length})`;
    return html`
      <details>
        <summary>${summaryLabel}</summary>
        ${filtered.map((entry) => {
          const scopeText = entry.scope ? ` · ${entry.scope}` : '';
          return html`<pre class="raw-log">
[${entry.source}${scopeText}]
${entry.text}</pre>`;
        })}
      </details>
    `;
  }

  private renderCard(item: SessionIssueItem) {
    const f = item.finding;
    const markerTag = this.showMarkerBadge
      ? html`<span class="marker-tag">${item.markerLabel}</span>`
      : null;

    return html`
      <article class="card">
        <div class="card-head">
          <div class="head-main">
            <span class="badge sev-${f.severity}">${f.severity}</span>
            <span class="badge owner">${this.ownerLabel(f.owner)}</span>
            <span class="title">${f.title}</span>
          </div>
          <button type="button" class="inspect-btn" @click=${() => this.inspectForm(item)}>
            Inspect form →
          </button>
        </div>

        <div class="context">
          <strong>${item.formName}</strong>
          <span>·</span>
          <span class="mono">${item.pageLabel}</span>
          ${item.pageTitle ? html`<span>(${item.pageTitle})</span>` : null}
          <span>·</span>
          <span>Stage: ${this.stageLabel(f.stage)}</span>
          ${markerTag}
        </div>

        <p class="explanation">${f.explanation}</p>
        ${this.renderMatchedHtml(f)} ${this.renderSnippet(f)}

        <a class="doc-link" href=${f.docUrl} target="_blank" rel="noopener noreferrer">
          <span>${f.docLabel}</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M3.5 2.5H9.5V8.5M9.5 2.5L2.5 9.5"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </a>

        ${this.renderRawLogs(item.rawEntries, f.matchedHtml)}
      </article>
    `;
  }

  private renderBody(visibleItems: SessionIssueItem[]) {
    if (this.items.length === 0) {
      const formLabel = this.totalForms === 1 ? 'form' : 'forms';
      const browseLabel = `Browse ${this.totalForms} ${formLabel}`;
      const browseBtn =
        this.totalForms > 0
          ? html`<button type="button" class="inspect-btn" @click=${this.browseForms}>
              ${browseLabel}
            </button>`
          : null;
      return html`
        <div class="empty-ok">
          <span>No issues found in this view.</span>
          ${browseBtn}
        </div>
      `;
    }

    if (visibleItems.length === 0) {
      return html`
        <div class="empty-neutral">No ${this.severityFilter} findings in this view.</div>
      `;
    }

    return html`
      <div class="list">
        ${repeat(
          visibleItems,
          (item) => `${item.formKey}::${item.finding.id}`,
          (item) => this.renderCard(item),
        )}
      </div>
    `;
  }

  render() {
    const errorCount = this.items.filter((i) => i.finding.severity === 'error').length;
    const warnCount = this.items.filter((i) => i.finding.severity === 'warning').length;
    const infoCount = this.items.filter((i) => i.finding.severity === 'info').length;
    const visibleItems =
      this.severityFilter === 'all'
        ? this.items
        : this.items.filter((i) => i.finding.severity === this.severityFilter);
    const formPlural = this.totalForms === 1 ? '' : 's';

    const infoActiveClass = this.severityFilter === 'info' ? 'sev-pill active' : 'sev-pill';
    const infoAriaPressed = this.severityFilter === 'info' ? 'true' : 'false';
    const infoPill =
      infoCount > 0 || this.severityFilter === 'info'
        ? html`
            <button
              type="button"
              class=${infoActiveClass}
              aria-pressed=${infoAriaPressed}
              @click=${() => {
                this.severityFilter = 'info';
              }}
            >
              Info (${infoCount})
            </button>
          `
        : null;

    return html`
      <div class="summary-bar">
        <div class="sev-pills" role="group" aria-label="Filter issues by severity">
          <button
            type="button"
            class="sev-pill ${this.severityFilter === 'all' ? 'active' : ''}"
            aria-pressed=${this.severityFilter === 'all' ? 'true' : 'false'}
            @click=${() => {
              this.severityFilter = 'all';
            }}
          >
            All (${this.items.length})
          </button>
          <button
            type="button"
            class="sev-pill ${this.severityFilter === 'error' ? 'active' : ''}"
            aria-pressed=${this.severityFilter === 'error' ? 'true' : 'false'}
            @click=${() => {
              this.severityFilter = 'error';
            }}
          >
            Errors (${errorCount})
          </button>
          <button
            type="button"
            class="sev-pill ${this.severityFilter === 'warning' ? 'active' : ''}"
            aria-pressed=${this.severityFilter === 'warning' ? 'true' : 'false'}
            @click=${() => {
              this.severityFilter = 'warning';
            }}
          >
            Warnings (${warnCount})
          </button>
          ${infoPill}
        </div>

        <div class="summary-meta">
          <span>${`Across ${this.totalForms} form${formPlural}`}</span>
          <button type="button" class="link-btn" @click=${this.browseForms}>
            Browse by form →
          </button>
        </div>
      </div>

      ${this.renderBody(visibleItems)}
    `;
  }
}
