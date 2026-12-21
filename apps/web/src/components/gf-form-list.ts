import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { FormDiagnosis } from '@good-form/diagnostics';

export interface FormListEntry {
  key: string;
  diagnosis: FormDiagnosis;
  markerLabel?: string;
}

@customElement('gf-form-list')
export class GfFormList extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
    }

    .list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .empty {
      padding: 18px 14px;
      color: var(--ink-muted);
      font-size: 13px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    .form-btn {
      width: 100%;
      text-align: left;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
      cursor: pointer;
      transition:
        border-color 0.12s ease,
        background-color 0.12s ease;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .form-btn:hover {
      border-color: var(--border-strong);
      background: #fcfcfd;
    }

    .form-btn.selected {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .form-btn.noise {
      opacity: 0.72;
    }

    .row-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
    }

    .name {
      font-weight: 600;
      font-size: 13px;
      color: var(--ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .origin {
      font-size: 11px;
      font-family: var(--font-mono);
      color: var(--ink-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-top: 2px;
      font-size: 11px;
      color: var(--ink-faint);
    }

    .badges {
      display: flex;
      gap: 4px;
      flex-shrink: 0;
    }

    .badge {
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.4;
    }

    .badge-err {
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
    }

    .badge-warn {
      background: var(--warn-bg);
      color: var(--warn);
      border: 1px solid var(--warn-border);
    }

    .badge-ok {
      background: var(--ok-bg);
      color: var(--ok);
      border: 1px solid var(--ok-border);
    }

    .src-tag {
      font-size: 10px;
      padding: 0 5px;
      border-radius: 3px;
      background: var(--surface-subtle);
      color: var(--ink-muted);
      border: 1px solid var(--border);
    }
  `;

  @property({ attribute: false }) forms: FormListEntry[] = [];
  @property({ type: String }) selectedFormKey = '';

  private selectForm(key: string): void {
    this.dispatchEvent(
      new CustomEvent<string>('select-form', {
        detail: key,
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    if (this.forms.length === 0) {
      return html`<div class="empty">No matching forms in this view.</div>`;
    }

    return html`
      <div class="list" role="listbox" aria-label="Forms in session">
        ${this.forms.map((entry) => {
          const fd = entry.diagnosis;
          const isSelected = entry.key === this.selectedFormKey;
          const totalIssues = fd.counts.error + fd.counts.warning;
          const markerTag = entry.markerLabel
            ? html`<span class="src-tag">${entry.markerLabel}</span>`
            : null;
          return html`
            <button
              type="button"
              class="form-btn ${isSelected ? 'selected' : ''} ${fd.isBackgroundNoise ? 'noise' : ''}"
              role="option"
              aria-selected=${isSelected ? 'true' : 'false'}
              @click=${() => this.selectForm(entry.key)}
            >
              <div class="row-top">
                <span class="name" title=${fd.displayName}>${fd.displayName}</span>
                <span class="badges">
                  ${
                    fd.counts.error > 0
                      ? html`<span class="badge badge-err">${fd.counts.error} err</span>`
                      : null
                  }
                  ${
                    fd.counts.warning > 0
                      ? html`<span class="badge badge-warn">${fd.counts.warning} warn</span>`
                      : null
                  }
                  ${
                    totalIssues === 0 && !fd.isBackgroundNoise
                      ? html`<span class="badge badge-ok">Clean</span>`
                      : null
                  }
                </span>
              </div>
              <div class="origin" title=${fd.form.origin}>${fd.form.origin}</div>
              <div class="meta">
                <span>${fd.form.fields.length} field${fd.form.fields.length === 1 ? '' : 's'}</span>
                <span class="badges">
                  ${markerTag}
                  ${
                    fd.form.sources.includes('autofill-internals')
                      ? html`<span class="src-tag">Autofill</span>`
                      : null
                  }
                  ${
                    fd.form.sources.includes('password-manager-internals')
                      ? html`<span class="src-tag">Passwords</span>`
                      : null
                  }
                </span>
              </div>
            </button>
          `;
        })}
      </div>
    `;
  }
}
