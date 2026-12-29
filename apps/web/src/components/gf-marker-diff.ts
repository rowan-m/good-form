import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { MarkerDiagnosis, MarkerDiff } from '@good-form/diagnostics';

@customElement('gf-marker-diff')
export class GfMarkerDiff extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
    }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 20px;
      box-shadow: var(--shadow-sm);
    }

    .controls {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 18px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }

    label {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    select {
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 5px 10px;
      background: var(--surface);
      font-size: 13px;
    }

    .summary-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }

    .stat {
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface-subtle);
    }

    .stat-num {
      font-size: 22px;
      font-weight: 700;
      line-height: 1.2;
    }

    .stat-label {
      font-size: 12px;
      color: var(--ink-muted);
    }

    .stat-ok {
      background: var(--ok-bg);
      border-color: var(--ok-border);
      color: var(--ok);
    }

    .stat-err {
      background: var(--err-bg);
      border-color: var(--err-border);
      color: var(--err);
    }

    h2.section-heading {
      margin: 16px 0 8px;
      font-size: 13px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
    }

    ul.diff-list {
      margin: 0;
      padding-left: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    li {
      font-size: 13px;
    }

    .mono {
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .table-wrap {
      max-width: 100%;
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      margin-bottom: 8px;
    }

    .transitions-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    .transitions-table th {
      text-align: left;
      padding: 8px 10px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
      background: var(--surface-subtle);
      border-bottom: 1px solid var(--border);
    }

    .transitions-table td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }

    .transitions-table tbody tr:last-child td {
      border-bottom: none;
    }

    .tag {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      margin-right: 6px;
    }

    .tag-ok {
      background: var(--ok-bg);
      color: var(--ok);
      border: 1px solid var(--ok-border);
    }

    .tag-warn {
      background: var(--warn-bg);
      color: var(--warn);
      border: 1px solid var(--warn-border);
    }

    .tag-err {
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
    }

    .empty {
      color: var(--ink-muted);
      font-size: 13px;
    }
  `;

  @property({ attribute: false }) markers: MarkerDiagnosis[] = [];
  @property({ type: Number }) beforeIndex = 0;
  @property({ type: Number }) afterIndex = 1;
  @property({ attribute: false }) diff?: MarkerDiff;

  private emitChange(before: number, after: number): void {
    this.dispatchEvent(
      new CustomEvent<{ before: number; after: number }>('diff-markers-change', {
        detail: { before, after },
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    if (!this.diff) return null;

    return html`
      <div class="card">
        <div class="controls">
          <label>
            Before:
            <select
              id="diff-before"
              name="diff-before"
              .value=${String(this.beforeIndex)}
              @change=${(e: Event) =>
                this.emitChange(Number((e.target as HTMLSelectElement).value), this.afterIndex)}
            >
              ${this.markers.map(
                (m) =>
                  html`<option value=${String(m.index)} ?selected=${m.index === this.beforeIndex}>
                    ${m.label}
                  </option>`,
              )}
            </select>
          </label>
          <label>
            After:
            <select
              id="diff-after"
              name="diff-after"
              .value=${String(this.afterIndex)}
              @change=${(e: Event) =>
                this.emitChange(this.beforeIndex, Number((e.target as HTMLSelectElement).value))}
            >
              ${this.markers.map(
                (m) =>
                  html`<option value=${String(m.index)} ?selected=${m.index === this.afterIndex}>
                    ${m.label}
                  </option>`,
              )}
            </select>
          </label>
        </div>

        <div class="summary-row">
          <div class="stat ${this.diff.resolved.length > 0 ? 'stat-ok' : ''}">
            <div class="stat-num">${this.diff.resolved.length}</div>
            <div class="stat-label">Resolved findings</div>
          </div>
          <div class="stat">
            <div class="stat-num">${this.diff.remaining.length}</div>
            <div class="stat-label">Remaining findings</div>
          </div>
          <div class="stat ${this.diff.added.length > 0 ? 'stat-err' : ''}">
            <div class="stat-num">${this.diff.added.length}</div>
            <div class="stat-label">New regressions</div>
          </div>
        </div>

        ${
          this.diff.fieldTransitions.length > 0
            ? html`
                <h2 class="section-heading">Field transitions</h2>
                <div class="table-wrap">
                  <table class="transitions-table">
                    <thead>
                      <tr>
                        <th scope="col">Status</th>
                        <th scope="col">Field</th>
                        <th scope="col">Before</th>
                        <th scope="col">After</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${this.diff.fieldTransitions.map(
                        (ft) => html`
                          <tr>
                            <td>
                              <span class="tag ${ft.improved ? 'tag-ok' : 'tag-warn'}"
                                >${ft.improved ? 'Improved' : 'Changed'}</span
                              >
                            </td>
                            <td class="mono">${ft.fieldName}</td>
                            <td class="mono">${ft.beforeSummary}</td>
                            <td class="mono">${ft.afterSummary}</td>
                          </tr>
                        `,
                      )}
                    </tbody>
                  </table>
                </div>
              `
            : null
        }

        <h2 class="section-heading">Resolved (${this.diff.resolved.length})</h2>
        ${
          this.diff.resolved.length === 0
            ? html`<p class="empty">No findings resolved between these markers.</p>`
            : html`
                <ul class="diff-list">
                  ${this.diff.resolved.map(
                    (item) => html`
                      <li>
                        <span class="tag tag-ok">Resolved</span>
                        <strong>${item.formName}:</strong> ${item.title}
                      </li>
                    `,
                  )}
                </ul>
              `
        }
        ${
          this.diff.added.length > 0
            ? html`
                <h2 class="section-heading">New findings (${this.diff.added.length})</h2>
                <ul class="diff-list">
                  ${this.diff.added.map(
                    (item) => html`
                      <li>
                        <span class="tag tag-err">${item.severity}</span>
                        <strong>${item.formName}:</strong> ${item.title}
                      </li>
                    `,
                  )}
                </ul>
              `
            : null
        }
        ${
          this.diff.remaining.length > 0
            ? html`
                <h2 class="section-heading">Remaining (${this.diff.remaining.length})</h2>
                <ul class="diff-list">
                  ${this.diff.remaining.map(
                    (item) => html`
                      <li>
                        <span class="tag tag-warn">${item.severity}</span>
                        <strong>${item.formName}:</strong> ${item.title}
                      </li>
                    `,
                  )}
                </ul>
              `
            : null
        }
      </div>
    `;
  }
}
