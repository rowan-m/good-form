import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { FieldRecord, RawLogEntry } from '@good-form/parsers';
import type { Finding } from '@good-form/diagnostics';

@customElement('gf-fix-drawer')
export class GfFixDrawer extends LitElement {
  static styles = css`
    :host {
      display: block;
    }

    .drawer {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 18px 20px;
      margin-top: 14px;
      box-shadow: var(--shadow-sm);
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

  render() {
    return html`
      <section class="drawer" aria-label="Field and finding details">
        <div class="header">
          <div>
            <h3 class="title">${this.heading}</h3>
            ${this.subheading ? html`<p class="subtitle">${this.subheading}</p>` : null}
          </div>
          <button type="button" class="close-btn" @click=${this.close}>Close</button>
        </div>

        ${this.findings.length === 0
          ? html`<div class="clean-note">No issues flagged for this field.</div>`
          : this.findings.map((f) => {
              const ownerLabel =
                f.owner === 'site'
                  ? 'Site fix'
                  : f.owner === 'browser'
                    ? 'Browser behaviour'
                    : 'Check';
              return html`
                <article class="finding-card">
                  <div class="finding-head">
                    <span class="badge sev-${f.severity}">${f.severity}</span>
                    <span class="badge owner">${ownerLabel}</span>
                    <span class="finding-title">${f.title}</span>
                  </div>
                  <p class="explanation">${f.explanation}</p>
                  ${f.fixSnippet
                    ? html`
                        <div class="snippet-wrap">
                          <pre><code>${f.fixSnippet}</code></pre>
                          <button
                            type="button"
                            class="copy-btn"
                            @click=${() => this.copySnippet(f.id, f.fixSnippet!)}
                          >
                            ${this.copiedId === f.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      `
                    : null}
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
            })}
        ${this.rawEntries.length > 0
          ? html`
              <details>
                <summary>Show raw log entries (${this.rawEntries.length})</summary>
                ${this.rawEntries.map(
                  (entry) => html`
                    <pre class="raw-log">[${entry.source}${entry.scope ? ` · ${entry.scope}` : ''}]
${entry.text}</pre>
                  `,
                )}
              </details>
            `
          : null}
      </section>
    `;
  }
}
