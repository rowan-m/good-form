import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  DOM_SNAPSHOT_DEVTOOLS_SNIPPET,
  tryParseDomSnapshotJson,
  type RawLogFileInput,
} from '@good-form/parsers';

export interface SnapshotSubmitDetail {
  fileInput: RawLogFileInput;
  formCount: number;
  fieldCount: number;
  url: string;
}

export interface SnapshotSubmitResult {
  kind: 'success' | 'empty' | 'error';
  headline: string;
  detail: string;
}

function getDeepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active instanceof HTMLElement ? active : null;
}

@customElement('gf-snapshot-modal')
export class GfSnapshotModal extends LitElement {
  static readonly styles = css`
    dialog {
      width: min(760px, calc(100vw - 32px));
      max-height: calc(100vh - 48px);
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-md);
      background: var(--surface);
      color: var(--ink);
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.22);
      overflow: hidden;
    }

    dialog::backdrop {
      background: rgba(15, 23, 42, 0.45);
    }

    .modal-shell {
      display: flex;
      flex-direction: column;
      max-height: calc(100vh - 48px);
    }

    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 18px 22px 14px;
      border-bottom: 1px solid var(--border);
    }

    .header h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .lead {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--ink-muted);
    }

    .body {
      padding: 18px 22px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .step-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }

    .step-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--ink);
    }

    .step-hint {
      margin: 6px 0 0;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .code-box {
      margin: 0;
      padding: 12px 14px;
      max-height: 210px;
      overflow: auto;
      background: #16191f;
      color: #eef2f7;
      border-radius: var(--radius-sm);
      font-family: var(--font-mono);
      font-size: 11.5px;
      line-height: 1.5;
      white-space: pre;
    }

    textarea {
      width: 100%;
      min-height: 110px;
      padding: 10px 12px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      font-family: var(--font-mono);
      font-size: 12px;
      resize: vertical;
      background: var(--surface);
      color: var(--ink);
    }

    .error-banner {
      margin-top: 8px;
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
      font-size: 12px;
    }

    .result-card {
      padding: 16px 18px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .result-card.kind-success {
      background: var(--ok-bg);
      border-color: var(--ok-border);
    }

    .result-card.kind-empty {
      background: var(--warn-bg);
      border-color: var(--warn-border);
    }

    .result-card.kind-error {
      background: var(--err-bg);
      border-color: var(--err-border);
    }

    .result-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }

    .result-card.kind-success .result-title {
      color: var(--ok);
    }

    .result-card.kind-empty .result-title {
      color: var(--warn);
    }

    .result-card.kind-error .result-title {
      color: var(--err);
    }

    .result-detail {
      margin: 0;
      font-size: 13px;
      color: var(--ink);
    }

    .footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 22px 16px;
      border-top: 1px solid var(--border);
      background: var(--surface-subtle);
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

    .btn-primary {
      background: var(--accent);
      color: #fff;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn-primary:hover {
      background: var(--accent-hover);
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .btn-copied {
      background: var(--ok-bg);
      color: var(--ok);
      border-color: var(--ok-border);
    }

    .copy-status {
      font-size: 12px;
      color: var(--ok);
      font-weight: 500;
    }
  `;

  @property({ type: Boolean }) open = false;
  @property({ type: Boolean }) hasActiveSession = false;
  @property({ attribute: false }) result: SnapshotSubmitResult | null = null;

  @state() private copied = false;
  @state() private pastedJson = '';
  @state() private errorMessage = '';
  @state() private localResult: SnapshotSubmitResult | null = null;
  private previouslyFocused: HTMLElement | null = null;

  protected updated(changed: Map<string, unknown>): void {
    if (changed.has('open')) {
      const dialog = this.renderRoot.querySelector('dialog');
      if (dialog) {
        if (this.open && !dialog.open) {
          this.previouslyFocused = getDeepActiveElement();
          this.copied = false;
          this.errorMessage = '';
          this.localResult = null;
          dialog.showModal();
        } else if (!this.open && dialog.open) {
          dialog.close();
          if (this.previouslyFocused?.isConnected) {
            this.previouslyFocused.focus();
          }
          this.previouslyFocused = null;
        }
      }
    }

    if (changed.has('result') && this.result) {
      void this.updateComplete.then(() => {
        this.renderRoot.querySelector<HTMLButtonElement>('#snapshot-result-primary')?.focus();
      });
    }
  }

  private requestClose(): void {
    this.localResult = null;
    this.dispatchEvent(new CustomEvent('close-modal', { bubbles: true, composed: true }));
  }

  private resetToInput(): void {
    this.localResult = null;
    this.errorMessage = '';
    this.dispatchEvent(new CustomEvent('clear-result', { bubbles: true, composed: true }));
  }

  private onDialogClick(e: MouseEvent): void {
    const dialog = this.renderRoot.querySelector('dialog');
    if (dialog && e.target === dialog) {
      this.requestClose();
    }
  }

  private onDialogCancel(e: Event): void {
    e.preventDefault();
    this.requestClose();
  }

  private async copySnippet(): Promise<void> {
    try {
      await navigator.clipboard.writeText(DOM_SNAPSHOT_DEVTOOLS_SNIPPET);
      this.copied = true;
      setTimeout(() => {
        this.copied = false;
      }, 2500);
    } catch {
      this.errorMessage =
        'Could not write to clipboard automatically. Select the code block above and copy it manually.';
    }
  }

  private submitSnapshot(): void {
    const trimmed = this.pastedJson.trim();
    if (!trimmed) return;

    const parsed = tryParseDomSnapshotJson(trimmed);
    if (!parsed) {
      this.errorMessage =
        'That does not look like a good-form DOM snapshot JSON. Run the snippet in DevTools Console on your form tab and paste the copied JSON here.';
      return;
    }

    const formCount = parsed.forms.length;
    const fieldCount = parsed.forms.reduce((sum, form) => sum + form.fields.length, 0);
    const hasUnownedLabels = Boolean(parsed.unownedLabels && parsed.unownedLabels.length > 0);
    const hasDevtoolsIssues = Boolean(parsed.devtoolsIssues && parsed.devtoolsIssues.length > 0);

    if (formCount === 0 && !hasUnownedLabels && !hasDevtoolsIssues) {
      const target = parsed.url || 'this page';
      this.pastedJson = '';
      this.errorMessage = '';
      this.localResult = {
        kind: 'empty',
        headline: 'No forms or inputs found in this snapshot',
        detail: `Captured 0 forms from ${target}. Make sure the form or modal is visible on screen before running the DevTools snippet (inputs inside Shadow DOM are not yet captured). Your current session was left unchanged.`,
      };
      void this.updateComplete.then(() => {
        this.renderRoot.querySelector<HTMLButtonElement>('#snapshot-result-primary')?.focus();
      });
      return;
    }

    const detail: SnapshotSubmitDetail = {
      fileInput: {
        fileName: 'dom-snapshot.json',
        html: trimmed,
      },
      formCount,
      fieldCount,
      url: parsed.url || '',
    };
    this.pastedJson = '';
    this.errorMessage = '';
    this.localResult = null;
    this.dispatchEvent(
      new CustomEvent<SnapshotSubmitDetail>('snapshot-submitted', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderResultView(activeResult: SnapshotSubmitResult) {
    const isSuccess = activeResult.kind === 'success';
    const roleAttr = activeResult.kind === 'error' ? 'alert' : 'status';
    const primaryLabel = isSuccess ? 'View findings' : 'Try another snapshot';
    const secondaryLabel = isSuccess ? 'Add another snapshot' : 'Close';

    return html`
      <div class="body">
        <div class="result-card kind-${activeResult.kind}" role=${roleAttr}>
          <h3 class="result-title">${activeResult.headline}</h3>
          <p class="result-detail">${activeResult.detail}</p>
        </div>
      </div>

      <div class="footer">
        <button
          type="button"
          class="btn"
          @click=${isSuccess ? this.resetToInput : this.requestClose}
        >
          ${secondaryLabel}
        </button>
        <button
          id="snapshot-result-primary"
          type="button"
          class="btn-primary"
          @click=${isSuccess ? this.requestClose : this.resetToInput}
        >
          ${primaryLabel}
        </button>
      </div>
    `;
  }

  private renderFormView() {
    const submitLabel = this.hasActiveSession ? 'Add to current session' : 'Analyse DOM snapshot';
    const copyBtnClass = this.copied ? 'btn btn-copied' : 'btn';
    const copyBtnLabel = this.copied ? 'Copied!' : 'Copy snippet';
    const copyNote = this.copied
      ? html`<span class="copy-status">Copied to clipboard</span>`
      : null;
    const hasError = Boolean(this.errorMessage);

    return html`
      <div class="body">
        <div>
          <div class="step-head">
            <h3 class="step-title">
              1. Copy and run this read-only snippet in Chrome DevTools Console
            </h3>
            <div style="display: flex; align-items: center; gap: 8px;">
              ${copyNote}
              <button type="button" class=${copyBtnClass} @click=${this.copySnippet}>
                ${copyBtnLabel}
              </button>
            </div>
          </div>
          <pre class="code-box"><code>${DOM_SNAPSHOT_DEVTOOLS_SNIPPET}</code></pre>
          <p class="step-hint">
            Open DevTools Console on your form tab, paste, and press Enter (type
            <code>allow pasting</code> first if Chrome prompts you). The console will confirm the
            snapshot was copied to your clipboard and print the captured object.
          </p>
        </div>

        <div>
          <div class="step-head">
            <label class="step-title" for="snapshot-json-input">
              2. Paste the copied JSON here
            </label>
          </div>
          <textarea
            id="snapshot-json-input"
            name="snapshot-json-input"
            aria-invalid=${hasError ? 'true' : 'false'}
            aria-describedby=${hasError ? 'snapshot-error' : nothing}
            placeholder='Paste the copied JSON here (starts with { "format": "good-form-dom-snapshot", ... })'
            .value=${this.pastedJson}
            @input=${(e: Event) => {
              this.pastedJson = (e.target as HTMLTextAreaElement).value;
              this.errorMessage = '';
            }}
          ></textarea>
          ${
            hasError
              ? html`<div id="snapshot-error" class="error-banner" role="alert">
                  ${this.errorMessage}
                </div>`
              : null
          }
        </div>
      </div>

      <div class="footer">
        <button type="button" class="btn" @click=${this.requestClose}>Cancel</button>
        <button
          type="button"
          class="btn-primary"
          ?disabled=${!this.pastedJson.trim()}
          @click=${this.submitSnapshot}
        >
          ${submitLabel}
        </button>
      </div>
    `;
  }

  render() {
    const heading = this.hasActiveSession
      ? 'Add DOM snapshot to current session'
      : 'Capture a live DOM snapshot';
    const activeResult = this.result ?? this.localResult;

    return html`
      <dialog
        aria-labelledby="snapshot-modal-title"
        @click=${this.onDialogClick}
        @cancel=${this.onDialogCancel}
      >
        <div class="modal-shell">
          <div class="header">
            <div>
              <h2 id="snapshot-modal-title">${heading}</h2>
              <p class="lead">
                Reads form, field, and label markup from your live page (never input values) to
                catch broken <code>&lt;label&gt;</code> links, missing <code>name</code> attributes,
                and SPA modals.
              </p>
            </div>
            <button type="button" class="btn" @click=${this.requestClose}>Close</button>
          </div>

          ${activeResult ? this.renderResultView(activeResult) : this.renderFormView()}
        </div>
      </dialog>
    `;
  }
}
