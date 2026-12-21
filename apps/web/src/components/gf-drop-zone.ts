import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { RawLogFileInput } from '@good-form/parsers';

@customElement('gf-drop-zone')
export class GfDropZone extends LitElement {
  static readonly styles = css`
    :host {
      display: flex;
      flex-direction: column;
    }

    .drop-surface {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      background: var(--surface);
      border: 1.5px dashed var(--border-strong);
      border-radius: var(--radius-md);
      padding: 36px 28px;
      text-align: center;
      transition:
        border-color 0.15s ease,
        background-color 0.15s ease;
      cursor: pointer;
    }

    .drop-surface:hover,
    .drop-surface.dragging {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .drop-title {
      font-size: 16px;
      font-weight: 600;
      margin: 0 0 8px;
      color: var(--ink);
    }

    .drop-sub {
      margin: 0 0 20px;
      color: var(--ink-muted);
      font-size: 13px;
      line-height: 1.65;
    }

    .drop-sub code {
      white-space: nowrap;
      font-family: var(--font-mono);
      font-size: 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 1px 5px;
      color: var(--ink);
    }

    .actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .btn-primary {
      background: var(--accent);
      color: #fff;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      padding: 8px 16px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.12s ease;
    }

    .btn-primary:hover {
      background: var(--accent-hover);
    }

    .btn-secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 8px 14px;
      font-weight: 500;
      cursor: pointer;
    }

    .btn-secondary:hover {
      background: var(--surface-subtle);
    }

    input[type='file'] {
      display: none;
    }

    .hint {
      margin-top: 14px;
      font-size: 12px;
      color: var(--ink-faint);
    }

    .paste-box {
      margin-top: 16px;
      text-align: left;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 16px;
    }

    textarea {
      width: 100%;
      min-height: 140px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      padding: 10px;
      font-family: var(--font-mono);
      font-size: 12px;
      resize: vertical;
      margin-bottom: 10px;
    }

    .error-banner {
      margin-top: 14px;
      text-align: left;
      background: var(--err-bg);
      color: var(--err);
      border: 1px solid var(--err-border);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
      font-size: 13px;
    }
  `;

  @property({ type: String }) errorMessage = '';
  @state() private dragging = false;
  @state() private showPaste = false;
  @state() private pastedHtml = '';

  private async readFiles(fileList: FileList | null): Promise<void> {
    if (!fileList || fileList.length === 0) return;
    const files: RawLogFileInput[] = [];
    for (const file of Array.from(fileList)) {
      const htmlText = await file.text();
      files.push({ fileName: file.name, html: htmlText });
    }
    this.dispatchEvent(
      new CustomEvent<RawLogFileInput[]>('logs-loaded', {
        detail: files,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.dragging = true;
  }

  private onDragLeave(): void {
    this.dragging = false;
  }

  private onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging = false;
    void this.readFiles(e.dataTransfer?.files ?? null);
  }

  private onFileChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    void this.readFiles(input.files);
    input.value = '';
  }

  private openPicker(e: Event): void {
    e.stopPropagation();
    const input = this.renderRoot.querySelector<HTMLInputElement>('#file-input');
    input?.click();
  }

  private submitPasted(): void {
    const trimmed = this.pastedHtml.trim();
    if (!trimmed) return;
    const fileName = trimmed.startsWith('{') ? 'pasted-dom-snapshot.json' : 'pasted-internals.html';
    this.dispatchEvent(
      new CustomEvent<RawLogFileInput[]>('logs-loaded', {
        detail: [{ fileName, html: trimmed }],
        bubbles: true,
        composed: true,
      }),
    );
    this.pastedHtml = '';
    this.showPaste = false;
  }

  render() {
    return html`
      <div
        class="drop-surface ${this.dragging ? 'dragging' : ''}"
        @dragover=${this.onDragOver}
        @dragleave=${this.onDragLeave}
        @drop=${this.onDrop}
        @click=${this.openPicker}
        role="button"
        tabindex="0"
        aria-label="Drop exported Chrome internals HTML log files"
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') this.openPicker(e);
        }}
      >
        <input
          id="file-input"
          type="file"
          accept=".html,.htm,.json,text/html,application/json"
          multiple
          @change=${this.onFileChange}
        />
        <p class="drop-title">Drop internals logs or DOM snapshots here</p>
        <p class="drop-sub">
          Accepts <code>autofill-internals-*.html</code>,
          <code>password-manager-internals-*.html</code>, and/or a
          <code>dom-snapshot.json</code> file together.
        </p>
        <div class="actions">
          <button type="button" class="btn-primary" @click=${this.openPicker}>
            Choose file(s)
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click=${(e: Event) => {
              e.stopPropagation();
              this.showPaste = !this.showPaste;
            }}
          >
            ${this.showPaste ? 'Hide paste box' : 'Paste HTML or JSON'}
          </button>
        </div>
        <div class="hint">Processed entirely in your browser. Nothing is uploaded or stored.</div>
      </div>

      ${
        this.showPaste
          ? html`
              <div class="paste-box">
                <textarea
                  placeholder="Paste exported HTML from chrome://autofill-internals or chrome://password-manager-internals, or a good-form DOM snapshot JSON..."
                  .value=${this.pastedHtml}
                  @input=${(e: Event) => {
                    this.pastedHtml = (e.target as HTMLTextAreaElement).value;
                  }}
                ></textarea>
                <button type="button" class="btn-primary" @click=${this.submitPasted}>
                  Analyse pasted HTML
                </button>
              </div>
            `
          : null
      }
      ${this.errorMessage ? html`<div class="error-banner">${this.errorMessage}</div>` : null}
    `;
  }
}
