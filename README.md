# good-form

Client-side diagnostic tool and CLI for analysing exported `chrome://autofill-internals` logs, `chrome://password-manager-internals` logs, and live DOM / DevTools `FormIssues` snapshots.

## Packages

- `packages/parsers` (`@good-form/parsers`) - Pure TypeScript parsers for `chrome://autofill-internals` HTML exports, `chrome://password-manager-internals` HTML exports, DOM / DevTools `FormIssues` JSON snapshots (including a self-contained browser collector snippet), and multi-source session correlation.
- `packages/diagnostics` (`@good-form/diagnostics`) - Deterministic form-issue rules covering labels, IDs/names, duplicate IDs/signatures, `autocomplete` tokens, Password Manager invariants, fill skips, post-fill JS clobbering, and Chrome DevTools `FormIssues`, with plain-English explanations, HTML/JS fix snippets, marker diffing, and Markdown/JSON formatters.
- `packages/cli` (`@good-form/cli`) - Terminal interface for scripting and agent workflows (`good-form <log.html> [dom-snapshot.json]`, `--html <page.html>`, `--print-collector`).
- `apps/web` (`@good-form/web`) - 100% client-side Lit + Vite web app (nothing leaves the browser).
- `samples/` - Minimal standalone HTML test pages (`index.html`, clean reference forms, and broken forms covering each diagnostic rule) with a zero-dependency local server for end-to-end log capture.

## Development

```bash
npm install
npm test
npm run dev
```

To serve the minimal sample test pages on a separate local origin (`http://127.0.0.1:4174/`):

```bash
npm run samples
```

## Companion DOM snapshot workflow

Chrome's `autofill-internals` log masks `id`-only controls missing `name` and does not log whether `<label>` elements are programmatically linked. Pair a DOM snapshot with an internals log (or run standalone):

```bash
# Print the self-contained browser collector snippet (run via DevTools Console, Playwright, or CDP)
node packages/cli/dist/index.js --print-collector

# Pair a live DOM snapshot with an autofill-internals export
node packages/cli/dist/index.js autofill-internals.html dom-snapshot.json

# Or inspect a static HTML page directly
node packages/cli/dist/index.js --html samples/broken-labels-and-ids.html
```
