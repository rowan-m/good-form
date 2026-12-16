import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { FieldDisplaySummary } from '@good-form/diagnostics';

@customElement('gf-field-table')
export class GfFieldTable extends LitElement {
  static styles = css`
    :host {
      display: block;
    }

    .table-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      overflow-x: auto;
      box-shadow: var(--shadow-sm);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th {
      text-align: left;
      padding: 10px 12px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-muted);
      background: var(--surface-subtle);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }

    td {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    tbody tr {
      cursor: pointer;
      transition: background-color 0.1s ease;
    }

    tbody tr:hover {
      background: #f9fafb;
    }

    tbody tr.selected {
      background: var(--accent-soft);
    }

    .field-primary {
      font-weight: 600;
      color: var(--ink);
    }

    .field-sub {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    .mono {
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 500;
      line-height: 1.4;
      white-space: nowrap;
    }

    .pill-ok {
      background: var(--ok-bg);
      color: var(--ok);
      border: 1px solid var(--ok-border);
    }

    .pill-warn {
      background: var(--warn-bg);
      color: var(--warn);
      border: 1px solid var(--warn-border);
    }

    .pill-err {
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
    }

    .pill-info {
      background: var(--info-bg);
      color: var(--info);
      border: 1px solid var(--info-border);
    }

    .pill-none {
      background: var(--surface-subtle);
      color: var(--ink-muted);
      border: 1px solid var(--border);
    }

    .issue-list {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }

    .empty {
      padding: 20px;
      color: var(--ink-muted);
      text-align: center;
    }
  `;

  @property({ attribute: false }) rows: FieldDisplaySummary[] = [];
  @property({ type: String }) selectedFieldKey = '';

  private selectField(key: string): void {
    this.dispatchEvent(
      new CustomEvent<string>('select-field', {
        detail: key,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private pillClass(state: string): string {
    if (state === 'error') return 'pill-err';
    if (state === 'warning') return 'pill-warn';
    if (state === 'ok') return 'pill-ok';
    return 'pill-none';
  }

  render() {
    if (this.rows.length === 0) {
      return html`<div class="table-wrap"><div class="empty">No fields recorded on this form.</div></div>`;
    }

    return html`
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Field</th>
              <th>HTML hint</th>
              <th>Chrome guess</th>
              <th>Fill outcome</th>
              <th>Issues</th>
            </tr>
          </thead>
          <tbody>
            ${this.rows.map((row) => {
              const selected = row.field.key === this.selectedFieldKey;
              const primaryLabel = row.field.label || row.field.name || `Field ${row.field.fieldIndex ?? ''}`;
              const subParts = [
                !row.field.name.trim()
                  ? 'no id/name'
                  : row.field.hasDomId && row.field.hasDomName === false
                    ? `id="${row.field.domId}" (no name)`
                    : `name="${row.field.domName || row.field.name}"`,
                row.field.inputType ? `type="${row.field.inputType}"` : null,
                row.field.isVisible === false ? 'hidden' : null,
              ].filter(Boolean);

              return html`
                <tr
                  class=${selected ? 'selected' : ''}
                  tabindex="0"
                  @click=${() => this.selectField(row.field.key)}
                  @keydown=${(e: KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      this.selectField(row.field.key);
                    }
                  }}
                >
                  <td>
                    <div class="field-primary">${primaryLabel}</div>
                    ${subParts.length > 0
                      ? html`<div class="field-sub">${subParts.join(' · ')}</div>`
                      : null}
                  </td>
                  <td>
                    <span
                      class="mono pill ${row.htmlHintOk
                        ? 'pill-ok'
                        : row.htmlHintLabel !== 'None'
                          ? 'pill-err'
                          : 'pill-none'}"
                    >
                      ${row.htmlHintLabel}
                    </span>
                  </td>
                  <td>
                    <span class="mono">${row.chromeGuessLabel}</span>
                  </td>
                  <td>
                    <span class="pill ${this.pillClass(row.fillOutcomeState)}">
                      ${row.fillOutcomeLabel}
                    </span>
                  </td>
                  <td>
                    ${row.findings.length === 0
                      ? html`<span class="pill pill-ok">No issues</span>`
                      : html`
                          <div class="issue-list">
                            ${row.findings.map((f) => {
                              const ownerText =
                                f.owner === 'site'
                                  ? 'Site fix'
                                  : f.owner === 'browser'
                                    ? 'Browser behaviour'
                                    : 'Check';
                              const cls =
                                f.severity === 'error'
                                  ? 'pill-err'
                                  : f.severity === 'warning'
                                    ? 'pill-warn'
                                    : 'pill-info';
                              return html`<span class="pill ${cls}">${ownerText}</span>`;
                            })}
                          </div>
                        `}
                  </td>
                </tr>
              `;
            })}
          </tbody>
        </table>
      </div>
    `;
  }
}
