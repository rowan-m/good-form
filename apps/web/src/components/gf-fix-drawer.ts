import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { FieldRecord, RawLogEntry } from '@good-form/parsers';
import type { Finding } from '@good-form/diagnostics';

@customElement('gf-fix-drawer')
export class GfFixDrawer extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
    }

    .drawer {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: var(--radius-md);
      padding: 18px 20px;
      margin-top: 14px;
      scroll-margin-top: 16px;
      scroll-margin-bottom: 24px;
      box-shadow: var(--shadow-sm);
    }

    .drawer:focus {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .drawer:focus:not(:focus-visible) {
      outline: none;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 14px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }

    .title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }

    .subtitle {
      margin: 3px 0 0;
      font-size: 12px;
      font-family: var(--font-mono);
      color: var(--ink-muted);
    }

    .close-btn {
      background: transparent;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
      color: var(--ink-muted);
    }

    .close-btn:hover {
      background: var(--surface-subtle);
      color: var(--ink);
    }

    .finding-card {
      padding: 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: #fbfcfd;
      margin-bottom: 12px;
    }

    .finding-head {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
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

    .finding-title {
      font-weight: 600;
      font-size: 13px;
    }

    .explanation {
      margin: 0 0 10px;
      color: var(--ink);
      font-size: 13px;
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

    .clean-note {
      padding: 12px 14px;
      background: var(--ok-bg);
      border: 1px solid var(--ok-border);
      color: var(--ok);
      border-radius: var(--radius-sm);
      font-size: 13px;
      margin-bottom: 12px;
    }

    details {
      margin-top: 10px;
      border-top: 1px solid var(--border);
      padding-top: 10px;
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
      max-height: 220px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
  `;

  @property({ type: String }) heading = '';
  @property({ type: String }) subheading = '';
  @property({ attribute: false }) field?: FieldRecord;
  @property({ attribute: false }) findings: Finding[] = [];
  @property({ attribute: false }) rawEntries: RawLogEntry[] = [];

  @state() private copiedId = '';

  protected updated(changed: Map<string, unknown>): void {
    if (changed.has('heading') || changed.has('findings')) {
      const details = this.renderRoot.querySelector('details');
      if (details) details.open = false;
    }
  }

  public focusAndReveal(): void {
    const drawer = this.renderRoot.querySelector<HTMLElement>('.drawer');
    if (!drawer) return;
    const rect = drawer.getBoundingClientRect();
    const fullyVisible = rect.top >= 0 && rect.bottom <= window.innerHeight;
    if (!fullyVisible) {
      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const block: ScrollLogicalPosition =
        rect.height > window.innerHeight - 40 ? 'start' : 'nearest';
      drawer.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block,
      });
    }
    drawer.focus({ preventScroll: true });
  }

  private close(): void {
    this.dispatchEvent(new CustomEvent('close-drawer', { bubbles: true, composed: true }));
  }

  private async copySnippet(id: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copiedId = id;
      setTimeout(() => {
        if (this.copiedId === id) this.copiedId = '';
      }, 1500);
    } catch {
      // Ignore clipboard failures in headless/restricted contexts.
    }
  }

  private renderOwnerLabel(owner: Finding['owner']): string {
    if (owner === 'site') return 'Site fix';
    if (owner === 'browser') return 'Browser behaviour';
    return 'Check';
  }

  private renderMatchedHtml(f: Finding) {
    if (!f.matchedHtml && !f.selector) return null;
    const locParts: string[] = [];
    if (f.selector) locParts.push(f.selector);
    if (f.line !== undefined) locParts.push(`line ${f.line}`);
    const locText = locParts.join(' · ');
    return html`
      <div class="matched-wrap">
        <div class="matched-label">
          <span>${f.matchedHtml ? 'Matched HTML' : 'Target element'}</span>
          ${locText ? html`<span class="selector-hint">${locText}</span>` : null}
        </div>
        ${
          f.matchedHtml ? html`<pre class="matched-code"><code>${f.matchedHtml}</code></pre>` : null
        }
      </div>
    `;
  }

  private renderFindingCard(f: Finding) {
    const ownerLabel = this.renderOwnerLabel(f.owner);
    const copyLabel = this.copiedId === f.id ? 'Copied' : 'Copy';
    return html`
      <article class="finding-card">
        <div class="finding-head">
          <span class="badge sev-${f.severity}">${f.severity}</span>
          <span class="badge owner">${ownerLabel}</span>
          <span class="finding-title">${f.title}</span>
        </div>
        <p class="explanation">${f.explanation}</p>
        ${this.renderMatchedHtml(f)}
        ${
          f.fixSnippet
            ? html`
                <div class="snippet-wrap">
                  <pre><code>${f.fixSnippet}</code></pre>
                  <button
                    type="button"
                    class="copy-btn"
                    @click=${() => this.copySnippet(f.id, f.fixSnippet!)}
                  >
                    ${copyLabel}
                  </button>
                </div>
              `
            : null
        }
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
      </article>
    `;
  }

  private renderBody() {
    if (this.findings.length === 0) {
      return html`<div class="clean-note">No issues flagged for this field.</div>`;
    }
    return this.findings.map((f) => this.renderFindingCard(f));
  }

  private renderRawLogs() {
    const shownHtml = this.findings
      .map((f) => f.matchedHtml)
      .filter((s): s is string => Boolean(s))
      .join('\n');
    const filtered = this.rawEntries.filter(
      (entry) => !(entry.source === 'dom-snapshot' && shownHtml && shownHtml.includes(entry.text)),
    );
    if (filtered.length === 0) return null;
    const allDom = filtered.every((e) => e.source === 'dom-snapshot');
    const summaryLabel = allDom
      ? `Show DOM snapshot context (${filtered.length})`
      : `Show raw Chrome log (${filtered.length})`;
    return html`
      <details>
        <summary>${summaryLabel}</summary>
        ${filtered.map(
          (entry) => html`
            <pre class="raw-log">
[${entry.source}${entry.scope ? ` · ${entry.scope}` : ''}]
${entry.text}</pre>
          `,
        )}
      </details>
    `;
  }

  render() {
    return html`
      <section class="drawer" tabindex="-1" aria-label="Field and finding details">
        <div class="header">
          <div>
            <h3 class="title">${this.heading}</h3>
            ${this.subheading ? html`<p class="subtitle">${this.subheading}</p>` : null}
          </div>
          <button type="button" class="close-btn" @click=${this.close}>Close</button>
        </div>

        ${this.renderBody()} ${this.renderRawLogs()}
      </section>
    `;
  }
}
