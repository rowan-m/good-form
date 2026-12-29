import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { buildFindingDiffSpans, type CodeSpan, type Finding } from '@good-form/diagnostics';

@customElement('gf-finding-diff')
export class GfFindingDiff extends LitElement {
  static readonly styles = css`
    :host {
      display: block;
      margin: 10px 0 12px;
    }

    .diff-box {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
      background: var(--surface);
    }

    .band + .band {
      border-top: 1px solid var(--border);
    }

    .band-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 6px 10px;
      font-size: 12px;
      border-bottom: 1px solid var(--border);
    }

    .band-head.no-code {
      border-bottom: none;
    }

    .band-problem .band-head {
      background: var(--err-bg);
    }

    .band-observed .band-head {
      background: var(--info-bg);
    }

    .band-fix .band-head {
      background: var(--ok-bg);
    }

    .band-title {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .band-pill {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      flex-shrink: 0;
    }

    .pill-problem {
      background: #fee2e2;
      color: #991b1b;
      border: 1px solid var(--err-border);
    }

    .pill-observed {
      background: #dbeafe;
      color: #1e40af;
      border: 1px solid var(--info-border);
    }

    .pill-fix {
      background: #dcfce7;
      color: #166534;
      border: 1px solid var(--ok-border);
    }

    .band-summary {
      color: var(--ink);
      font-weight: 500;
      font-size: 12px;
      word-break: break-word;
    }

    .band-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .loc-hint {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-muted);
    }

    .source-tag {
      font-size: 10.5px;
      color: var(--ink-muted);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 0 7px;
    }

    .copy-btn {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      padding: 2px 9px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }

    .copy-btn:hover {
      background: var(--surface-subtle);
    }

    .copy-btn.copied {
      background: #dcfce7;
      color: #166534;
      border-color: var(--ok-border);
    }

    .code-body {
      margin: 0;
      padding: 8px 0;
      overflow-x: auto;
      font-family: var(--font-mono);
      font-size: 12px;
      line-height: 1.55;
    }

    .band-problem .code-body {
      background: #fffafa;
      border-left: 3px solid var(--err);
    }

    .band-observed .code-body {
      background: #f8fbff;
      border-left: 3px solid var(--info);
    }

    .band-fix .code-body {
      background: #f6fef9;
      border-left: 3px solid var(--ok);
    }

    .code-line {
      display: flex;
      padding: 0 12px 0 0;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .gutter {
      user-select: none;
      width: 26px;
      flex-shrink: 0;
      text-align: center;
      font-weight: 700;
    }

    .band-problem .gutter {
      color: var(--err);
    }

    .band-observed .gutter {
      color: var(--info);
    }

    .band-fix .gutter {
      color: var(--ok);
    }

    .line-text {
      flex: 1;
      min-width: 0;
      color: var(--ink);
    }

    .line-comment .line-text {
      color: var(--ink-muted);
    }

    .line-comment .gutter {
      opacity: 0.45;
    }

    mark.diff-del {
      background: #fee2e2;
      color: #991b1b;
      border-radius: 3px;
      padding: 1px 2px;
      font-weight: 600;
      text-decoration: underline;
      text-decoration-style: wavy;
      text-decoration-color: rgba(185, 28, 28, 0.55);
      text-underline-offset: 2px;
    }

    mark.diff-add {
      background: #dcfce7;
      color: #166534;
      border-radius: 3px;
      padding: 1px 2px;
      font-weight: 600;
    }
  `;

  @property({ attribute: false }) finding?: Finding;
  @state() private copied = false;

  private async copyFix(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied = true;
      setTimeout(() => {
        this.copied = false;
      }, 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  private renderSpan(span: CodeSpan) {
    if (span.kind === 'del') {
      return html`<mark class="diff-del">${span.text}</mark>`;
    }
    if (span.kind === 'add') {
      return html`<mark class="diff-add">${span.text}</mark>`;
    }
    return span.text;
  }

  private renderCodeLines(lines: CodeSpan[][], gutterSymbol: string) {
    return html`
      <div class="code-body">
        ${lines.map((spans) => {
          const fullText = spans
            .map((s) => s.text)
            .join('')
            .trimStart();
          const isComment = fullText.startsWith('<!--') || fullText.startsWith('//');
          const rowClass = isComment ? 'code-line line-comment' : 'code-line';
          return html`
            <div class=${rowClass}>
              <span class="gutter" aria-hidden="true">${gutterSymbol}</span>
              <code class="line-text">${spans.map((span) => this.renderSpan(span))}</code>
            </div>
          `;
        })}
      </div>
    `;
  }

  private renderProblemBand(
    finding: Finding,
    currentSource: 'html' | 'chrome-log' | null,
    currentLines: CodeSpan[][],
  ) {
    const hasProblemContent =
      Boolean(finding.problemSummary) ||
      Boolean(finding.selector) ||
      finding.line !== undefined ||
      currentLines.length > 0;
    if (!hasProblemContent) return null;

    const isObservedOnly = finding.owner === 'browser' || finding.severity === 'info';
    const bandClass = isObservedOnly ? 'band band-observed' : 'band band-problem';
    const pillClass = isObservedOnly ? 'band-pill pill-observed' : 'band-pill pill-problem';
    const pillLabel = isObservedOnly ? 'Observed' : 'Problem';
    const gutter = isObservedOnly ? '·' : '−';
    const headClass = currentLines.length > 0 ? 'band-head' : 'band-head no-code';

    const locParts: string[] = [];
    if (finding.selector) locParts.push(finding.selector);
    if (finding.line !== undefined) locParts.push(`line ${finding.line}`);
    const locText = locParts.join(' · ');

    const sourceBadge =
      currentSource === 'chrome-log' ? html`<span class="source-tag">From Chrome log</span>` : null;

    return html`
      <div class=${bandClass}>
        <div class=${headClass}>
          <div class="band-title">
            <span class=${pillClass}>${pillLabel}</span>
            ${
              finding.problemSummary
                ? html`<span class="band-summary">${finding.problemSummary}</span>`
                : null
            }
          </div>
          <div class="band-meta">
            ${sourceBadge} ${locText ? html`<span class="loc-hint">${locText}</span>` : null}
          </div>
        </div>
        ${currentLines.length > 0 ? this.renderCodeLines(currentLines, gutter) : null}
      </div>
    `;
  }

  private renderFixBand(finding: Finding, fixKind: 'html' | 'js' | null, fixLines: CodeSpan[][]) {
    if (!finding.fixSnippet && !finding.fixSummary) return null;

    const fixLabel = fixKind === 'js' ? 'Suggested fix (JS)' : 'Suggested fix';
    const headClass = fixLines.length > 0 ? 'band-head' : 'band-head no-code';
    const copyClass = this.copied ? 'copy-btn copied' : 'copy-btn';
    const copyText = this.copied ? 'Copied!' : 'Copy fix';
    const snippet = finding.fixSnippet;

    return html`
      <div class="band band-fix">
        <div class=${headClass}>
          <div class="band-title">
            <span class="band-pill pill-fix">${fixLabel}</span>
            ${
              finding.fixSummary
                ? html`<span class="band-summary">${finding.fixSummary}</span>`
                : null
            }
          </div>
          <div class="band-meta">
            ${
              snippet
                ? html`
                    <button type="button" class=${copyClass} @click=${() => this.copyFix(snippet)}>
                      ${copyText}
                    </button>
                  `
                : null
            }
          </div>
        </div>
        ${fixLines.length > 0 ? this.renderCodeLines(fixLines, '+') : null}
      </div>
    `;
  }

  render() {
    if (!this.finding) return null;
    const diff = buildFindingDiffSpans(this.finding);
    const problemBand = this.renderProblemBand(this.finding, diff.currentSource, diff.currentLines);
    const fixBand = this.renderFixBand(this.finding, diff.fixKind, diff.fixLines);

    if (!problemBand && !fixBand) return null;

    return html`<div class="diff-box">${problemBand}${fixBand}</div>`;
  }
}
