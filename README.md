# good-form

`good-form` is a local CLI and client-side web app for finding HTML form, accessibility, Chrome Autofill, and Chrome Password Manager failures on any website. It checks static markup, live DOM snapshots, and exported `chrome://autofill-internals` or `chrome://password-manager-internals` logs, then explains each failure in plain English with HTML or JavaScript fixes. Everything runs locally in Node.js or your browser, so no form data or logs leave your machine.

## Prerequisites and setup

- **Node.js 22 or newer** (tested in CI on Node 22).
- **Desktop Chrome** (optional, required only when capturing `chrome://autofill-internals` or `chrome://password-manager-internals` logs; static HTML and DOM snapshot audits run in Node alone).

`good-form` is not yet published to npm. Clone the repository, install dependencies, and build the workspace packages from source:

```bash
git clone https://github.com/rowan-m/good-form.git
cd good-form
npm install
npm run build
```

After building, run the CLI from inside the cloned repository with `npx --no-install good-form` (or `node packages/cli/dist/index.js`). Always include `--no-install` when running via `npx`: an unrelated `good-form` package exists on npm, and `--no-install` ensures `npx` only uses the local workspace binary. If you want a global `good-form` command that works from any directory, run `npm link` inside `packages/cli`.

## Quick start

Choose the capture method that matches what you are debugging. You can run any method on its own or combine them in one command.

| Goal | What to run |
| --- | --- |
| Quick check of local or server-rendered HTML | `npx --no-install good-form --html checkout.html --url https://example.com/checkout` |
| Live SPA, modal, or authenticated page markup | Capture a DOM snapshot in DevTools or Playwright, then run `npx --no-install good-form dom-snapshot.json` |
| Full Chrome Autofill and Password Manager trace | Export Chrome internals logs, optionally pair with `dom-snapshot.json`, and run the CLI or web app |

### 1. Check static HTML or a local page

Try the CLI immediately against one of the bundled broken sample forms:

```bash
npx --no-install good-form --html samples/broken-autocomplete.html --url https://example.com/checkout
```

To audit a server-rendered live page or local dev server without opening Chrome, save its HTML and pass `--html`:

```bash
curl -sL http://localhost:3000/checkout -o checkout.html
npx --no-install good-form --html checkout.html --url http://localhost:3000/checkout
```

Pass `--url` so findings report the real origin instead of `file://`.

### 2. Audit a live site or SPA with a DOM snapshot

Client-rendered apps, dynamic modals, and authenticated flows need a snapshot of the live DOM. Chrome's internals logs also hide two common markup bugs: they copy `id` into the logged `Name` field when `name` is missing, and they do not record whether `<label>` elements are programmatically linked.

1. Print the self-contained browser collector snippet:

   ```bash
   npx --no-install good-form --print-collector
   ```

2. Open the target page in Chrome DevTools Console and copy the snapshot JSON to your clipboard by wrapping the snippet in `copy(...)`:

   ```js
   copy(/* paste output of --print-collector here */)
   ```

   You can also copy the wrapped `copy(...)` command in one click from the local web app (`npm run dev`).

3. Save the copied JSON as `dom-snapshot.json` and analyse it:

   ```bash
   npx --no-install good-form dom-snapshot.json
   ```

To automate this in Playwright, evaluate the snippet returned by `--print-collector` (or import `DOM_SNAPSHOT_COLLECTOR_SCRIPT` from `@good-form/parsers`) inside `page.evaluate(...)`, write the returned object to a `.json` file, and pass it to `npx --no-install good-form`.

### 3. Trace live Chrome Autofill and Password Manager behaviour

Static DOM inspection cannot see Chrome's field-classification heuristics, fill skips (such as cross-origin iframe blocks or section mismatches), post-fill JavaScript clearing values, or blocked save prompts. Capture Chrome's internals logs to inspect the full fill lifecycle:

1. **Open the internals page first** in a normal (non-Incognito) desktop Chrome tab: `chrome://autofill-internals` for addresses and payments, and/or `chrome://password-manager-internals` for sign-in and sign-up. Keep **Display PII** unchecked so personal values stay scrubbed in the export.
2. **Click Add Marker** right before testing so `good-form` can isolate your flow. To compare before and after a fix, click **Add Marker** again before re-testing.
3. **Reproduce the flow** in another tab: load the form, trigger autofill (you can enable test profiles via Chrome DevTools -> **Autofill** -> **Show test addresses**), and submit.
4. **Click Download Log** to save the `.html` export, then pass one or more files together so `good-form` correlates them into a single session:

   ```bash
   npx --no-install good-form autofill-internals.html password-manager-internals.html dom-snapshot.json
   ```

You can also drag-and-drop or paste those same files into the local web app (`npm run dev`).

## Reading the output

Running `npx --no-install good-form --html samples/broken-autocomplete.html --url https://example.com/checkout` produces a Markdown report with a finding count, per-form lifecycle strip, actionable fixes, and a field summary table:

````markdown
# Chrome Autofill Diagnostic Summary

Logs: dom-snapshot

**Findings:** 2 error(s), 5 warning(s), 0 info

## Initial capture

### broken-login-autocomplete (https://example.com)
_Parsed: 2 fields | Classified: 2 issues | Filled: Not triggered | Post-fill JS: No fill recorded | Saved: Not submitted_

- **[ERROR · Site fix] Invalid autocomplete="username email" on "Email (autocomplete="username email") (email)"**
  "username email" is not a valid WHATWG autocomplete token (for example, combining two field types like "username email" is invalid). Chrome silently ignores the attribute and guesses via heuristics.
  ```html
  <input name="email" type="email" autocomplete="username">
  ```
  Docs: https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete

| Field | HTML hint | Chrome guess | Fill outcome |
| --- | --- | --- | --- |
| Email (autocomplete="username email") | autocomplete="username email" | DOM: email | Not triggered |
| Password (autocomplete="off") | autocomplete="off" | DOM: current-password | Not triggered |
````

### Lifecycle stages

Each form reports five stages in order: **Parsed**, **Classified**, **Filled**, **Post-fill JS**, and **Saved**. Stages that require browser runtime logs show `Not triggered`, `No fill recorded`, or `Not submitted` when running on DOM snapshots or `--html` alone.

### Severities and ownership tags

| Tag | Meaning |
| --- | --- |
| `ERROR` | Broken HTML, invalid token, broken Password Manager invariant, blocked fill, or JS clearing an autofilled value. |
| `WARNING` | Missing semantic hints, unstable IDs, heuristic fallback risk, section mismatch, or JS shortening a value. |
| `INFO` | Advisory detail such as `aria-label` without a visible `<label>`, pre-filled skip, or JS reformatting. |
| `Site fix` | Change required in the website's HTML, attributes, iframe policy, or JavaScript. |
| `Browser behaviour` | Expected browser separation (for example, Chrome separating credit card fills from address fills). |
| `Check` | Needs manual confirmation (such as pre-filled values, user-modified fields, or save suppression). |

### Exit codes

- `0`: Help printed, collector snippet printed, or analysis completed (including when errors or warnings are reported).
- `1`: Invalid CLI flags, missing inputs, invalid `--format` or `--diff` syntax, or a `--diff` marker index that does not exist in the session. Unreadable files or unrecognised input formats exit non-zero with an error message.

Because successful analyses always exit `0`, CI checks that want to fail on errors should inspect `totalFindings.error` from `--format json`:

```bash
npx --no-install good-form --html checkout.html --format json | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  process.exit(d.totalFindings.error > 0 ? 1 : 0);
"
```

## CLI reference

```text
Usage: good-form <input1> [input2 ...] [options]
```

Positional arguments accept any combination of `chrome://autofill-internals` HTML exports, `chrome://password-manager-internals` HTML exports, and `good-form-dom-snapshot` JSON files.

| Option | Description |
| --- | --- |
| `--html <page.html>` | Inspect a static HTML file directly as a DOM snapshot (repeatable). |
| `--url <url>` | URL/origin label applied to static `--html` inputs (defaults to `file://<path>`). |
| `--print-collector` | Print the self-contained browser JS DOM snapshot collector snippet to stdout. |
| `--format <markdown\|json>` | Output format. Defaults to `markdown`. |
| `--marker <N>` | Filter Markdown output to marker index `N` (`0` is initial capture; `1+` match Chrome **Add Marker** clicks). |
| `--diff <A:B>` | Compare marker `A` against marker `B` (for example `--diff 1:2`) to list resolved, remaining, and new findings plus field transitions. |
| `--include-noise` | Include hidden, empty, or CAPTCHA-only background forms in Markdown output (hidden by default). |
| `-h`, `--help` | Show CLI usage help. |

### Common CLI workflows

Compare marker 1 (before a fix) against marker 2 (after a fix) inside one Chrome internals export:

```bash
npx --no-install good-form autofill-internals.html --diff 1:2
```

Export structured JSON for scripts or CI pipelines (note that `--format json` always emits the full `SessionDiagnosis` object, plus `diff` when `--diff` is passed; `--marker` and `--include-noise` filter Markdown output only):

```bash
npx --no-install good-form autofill-internals.html dom-snapshot.json --format json > report.json
```

If your automation also collects Chrome DevTools Protocol `Audits.GenericIssueDetails` form issues, attach them to a `good-form-dom-snapshot` JSON file under the optional `devtoolsIssues` array. `good-form` deduplicates them against its native DOM checks and surfaces any remaining issues under `devtools-form-issue`.

## What good-form checks

All 16 diagnostic rules are deterministic and grouped across the five lifecycle stages.

| Stage | Rule ID | Input source | What it catches |
| --- | --- | --- | --- |
| Parsed | `aborted-form-parsing` | Autofill internals | Chrome aborted parsing (for example, too few recognisable fields for local heuristics). |
| Parsed | `unowned-synthetic-form` | Any | Controls outside a `<form>` merge into one synthetic page form and lose submit hints. |
| Parsed | `unlinked-label` | DOM / HTML | Empty `for=""`, `for` matching a `name` or missing `id`, non-labelable target, unassociated `<label>`, or `<label>` used as a group heading. |
| Parsed | `unlabelled-field` | DOM / HTML | Broken `aria-labelledby` IDs, placeholder-only or unlabelled inputs, or `aria-label` without a visible `<label>`. |
| Parsed | `duplicate-field-id` | DOM / HTML | Duplicate `id` values breaking `<label for>`, ARIA links, and field disambiguation. |
| Parsed | `missing-field-name-or-id` | Any | Control sets neither `id` nor `name`, collapsing field signatures and omitting it from `FormData`. |
| Parsed | `missing-field-name` | DOM / HTML | Control sets `id` but omits `name`, excluding it from form submission and tying signatures to `id`. |
| Parsed | `unstable-field-identifier` | Any | Generated `id` or `name` (such as React `useId()` `:r0:`/`«r0»` or UUIDs) breaking server predictions across renders. |
| Parsed | `duplicate-field-signature` | Any | Multiple non-radio/checkbox controls sharing one Chrome signature or duplicate `name`. |
| Classified | `missing-or-unrecognised-autocomplete` | Any | Empty `autocomplete=""`, invalid or compound tokens (`username email`), non-standard aliases (`phone`, `zip`, `cvv`), `autocomplete="off"`, suppression strings (`nope`), token placed in `id`/`name`, or missing token on user-data fields. |
| Classified | `heuristic-misfire` | Internals logs | Numeric OTP/2FA field misclassified as card CVC, or login username matching Address `EMAIL_ADDRESS` heuristics without `autocomplete="username"`. |
| Classified | `gpm-autocomplete-invariants-broken` | Password internals or DOM / HTML | Form violates Chrome Password Manager limits (>1 `username`, >1 `current-password`, >2 `new-password`, or password token on non-`type="password"`), causing Chrome to discard all autocomplete hints on that form. |
| Parsed / Classified | `devtools-form-issue` | DOM snapshot (`devtoolsIssues`) | Any CDP DevTools `FormIssues` entry not already covered by the rules above. |
| Filled | `field-skipped-on-fill` | Autofill internals | Field skipped due to cross-origin iframe policy (`allow="shared-autofill"`), billing address inside a card fill, section mismatch, hidden/unfocusable control, user/JS edit, or pre-filled value. |
| Post-fill JS | `js-clobbered-autofill` | Autofill internals | Site JavaScript cleared, shortened (for example, `maxlength="10"` phone field without `tel-national`), or reformatted an autofilled value. |
| Saved | `save-or-import-blocked` | Internals logs | Suppressed autofill suggestions, failed address profile import, disabled/unoffered card upload, or Password Manager save drop. |

### Reference specifications and guides

- [WHATWG HTML Standard: Autofill](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill)
- [MDN: HTML `autocomplete` attribute](https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete)
- [web.dev: Help users avoid re-entering data](https://web.dev/learn/forms/autofill)
- [web.dev: Form fields and labels](https://web.dev/learn/forms/fields)
- [web.dev: Help users access forms](https://web.dev/learn/forms/accessibility)
- [web.dev: Sign-in form best practices](https://web.dev/articles/sign-in-form-best-practices)
- [web.dev: Payment and address form best practices](https://web.dev/articles/payment-and-address-form-best-practices)
- [web.dev: SMS OTP form best practices](https://web.dev/articles/sms-otp-form)
- [Chrome Developers: Shared Autofill across iframes](https://developer.chrome.com/blog/shared-autofill)

## Web app and sample pages

Start the 100% client-side Lit + Vite web app locally (typically at `http://localhost:5173`):

```bash
npm run dev
```

Drop or paste one or more Chrome internals HTML exports and DOM snapshot JSON files to filter by origin or marker, inspect the 5-stage lifecycle and raw log evidence per field, compare markers side-by-side, copy Markdown, or download JSON.

To practise capturing logs end-to-end against clean reference forms and broken examples covering every rule, serve the bundled sample pages on `http://127.0.0.1:4174/`:

```bash
npm run samples
```

The sample server handles `POST /submitted` with a `303` redirect so Chrome Autofill and Password Manager observe a real navigation and trigger save/import flows.

## Packages and development

| Path | Package | Role |
| --- | --- | --- |
| `packages/parsers` | `@good-form/parsers` | TypeScript parsers for Chrome internals exports, DOM/DevTools snapshots, the browser collector snippet, and multi-source session correlation. |
| `packages/diagnostics` | `@good-form/diagnostics` | Deterministic diagnostic rules, plain-English explanations, fix snippets, marker diffing, and Markdown/JSON formatters. |
| `packages/cli` | `@good-form/cli` | Node CLI (`good-form`) for terminal, script, and CI workflows. |
| `apps/web` | `@good-form/web` | Client-side Lit + Vite web interface. |
| `samples/` | (none) | Five clean reference forms, seven broken forms, and a zero-dependency local HTTP server. |

Run verification checks from the repository root:

```bash
npm run build      # Build parsers, diagnostics, cli, and web
npm run typecheck  # Type-check all workspaces
npm test           # Run Vitest unit tests once
npm run test:watch # Run Vitest in watch mode
```

## License

Apache 2.0. See [LICENSE](LICENSE).
