# good-form

`good-form` is a local web app and CLI for diagnosing HTML form, accessibility, Chrome Autofill, and Chrome Password Manager failures. Everything runs locally in your browser or Node.js, so no form data or logs leave your machine.

## How it works

1. **Capture** live form behaviour from Chrome (`chrome://autofill-internals` or `chrome://password-manager-internals`), grab a DOM snapshot, or inspect static HTML ([Capture your own site](#capture-your-own-site)).
2. **Inspect** every issue in the file immediately in the web app or terminal ([Try the demo](#try-the-demo), [CLI and CI](#cli-and-ci)).
3. **Fix** the HTML attributes, labels, or post-fill JavaScript using the suggested snippets ([What good-form checks](#what-good-form-checks)).

Jump to: [Setup](#setup) · [Try the demo](#try-the-demo) · [Capture your own site](#capture-your-own-site) · [CLI and CI](#cli-and-ci) · [Advanced: markers](#advanced-comparing-runs-with-markers) · [What good-form checks](#what-good-form-checks) · [Development](#development)

## Setup

Requires **Node.js 22.13+** and **desktop Chrome** for live browser logs (Node alone works for static HTML and DOM snapshots).

```bash
git clone https://github.com/rowan-m/good-form.git
cd good-form
npm install
npm run build
```

For the CLI, run `npx --no-install good-form` from the repo root (the `--no-install` flag avoids an unrelated `good-form` package on npm), or run `npm link` inside `packages/cli` for a global `good-form` command.

## Try the demo

Start the web app and bundled sample forms in two terminals:

```bash
npm run dev       # Web app: http://localhost:5173
npm run samples   # Sample forms: http://127.0.0.1:4174/
```

Capture and inspect a real autofill failure:

1. Open `chrome://autofill-internals` in a normal (non-Incognito) Chrome tab. Leave **Display PII** unchecked.
2. Open [broken-js-clobber.html](http://127.0.0.1:4174/broken-js-clobber.html), autofill an address into **Full name**, and click **Continue**. If you have no saved addresses, open Chrome DevTools -> **More tools (⋮)** -> **Autofill** and tick **Show test addresses**.
3. Switch back to `chrome://autofill-internals`, click **Download Log**, and drop the `.html` file onto [http://localhost:5173](http://localhost:5173).
4. **All issues** opens directly on the `js-clobbered-autofill` findings with explanations and copyable fixes. Click **By form** (or **Inspect form**) for the field table and 5-stage lifecycle strip. (You can also click **Try sample form** on the landing screen or paste raw `<form>` HTML directly without capturing anything first.)

Other local sample pages to try at [http://127.0.0.1:4174/](http://127.0.0.1:4174/):

- [address-good.html](http://127.0.0.1:4174/address-good.html): clean reference address form
- [broken-password-manager.html](http://127.0.0.1:4174/broken-password-manager.html): Password Manager violations (capture with `chrome://password-manager-internals`)
- [broken-fill-skips.html](http://127.0.0.1:4174/broken-fill-skips.html): mixed sections and hidden fields
- [broken-labels-and-ids.html](http://127.0.0.1:4174/broken-labels-and-ids.html): broken labels and missing `name` attributes (best paired with a [DOM snapshot](#pair-a-dom-snapshot))

## Capture your own site

Choose what to capture based on the bug you are seeing. You can load one file or combine them into one session.

| Failure you are observing                                        | What to capture                                             |
| ---------------------------------------------------------------- | ----------------------------------------------------------- |
| Address or card will not fill, skips fields, or JS clears values | `chrome://autofill-internals` export + DOM snapshot         |
| Password Manager will not offer, fill, or save credentials       | `chrome://password-manager-internals` export + DOM snapshot |
| Broken labels, missing `name`/`id`, or form inside an SPA modal  | DOM snapshot (or `--html` for static pages)                 |

### Live Chrome internals logs

Chrome only records events while the internals tab is open, and Incognito disables or alters autofill behaviour.

1. Open `chrome://autofill-internals` (addresses, cards, OTPs) or `chrome://password-manager-internals` (sign-in, sign-up, password change) in a normal Chrome tab **before** loading your site. Keep **Display PII** unchecked.
2. Open your page (and any modal or checkout step), trigger autofill, and submit the form.
3. Click **Download Log** and drop the `.html` file onto [http://localhost:5173](http://localhost:5173) or pass it to the [CLI](#cli-and-ci).

### Pair a DOM snapshot

Chrome internals logs omit `<label>` links and fall back to using `id` as the field name when `name` is missing. A DOM snapshot catches both and inspects client-rendered SPA modals.

**Using the web app (recommended):**

1. Open [http://localhost:5173](http://localhost:5173) and click **DOM snapshot…** (or **+ DOM snapshot** in the top bar once a log is loaded) to view and copy the read-only DevTools snippet.
2. On your form tab, open Chrome DevTools **Console**, paste the snippet, and press Enter (type `allow pasting` first if Chrome prompts you). The console copies the snapshot JSON to your clipboard and prints a confirmation count.
3. Return to the modal and paste the JSON into Step 2 to analyse it on its own or pair it with your active log.

**Using the CLI or Playwright:**

- Save the JSON copied from DevTools to `dom-snapshot.json` and pass it directly to `npx --no-install good-form dom-snapshot.json`.
- For automated Playwright tests, run `npx --no-install good-form --print-collector` (or import `DOM_SNAPSHOT_COLLECTOR_SCRIPT` from `@good-form/parsers`) and evaluate the returned expression inside `page.evaluate(...)`.

### Reading the web app

- **All issues (default):** lists every error, warning, and info finding across the file with plain-English explanations, copyable fixes, and severity filters.
- **By form:** shows each form's 5-stage lifecycle (**Parsed**, **Classified**, **Filled**, **Post-fill JS**, **Saved**) and per-field table.
- **Filters and export:** filter by page/file or marker, toggle ignored/empty background forms, and use **+ DOM snapshot**, **+ Add log file**, **Copy Markdown**, or **Download JSON** in the top bar.

| Tag                 | Meaning                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ERROR`             | Broken HTML, invalid `autocomplete` value, broken Password Manager rule, blocked fill, or JavaScript clearing an autofilled value.                  |
| `WARNING`           | Missing `autocomplete` hints, unstable IDs, relying on Chrome's built-in guesswork, mismatched shipping/billing sections, or JS shortening a value. |
| `INFO`              | Advisory detail such as `aria-label` without a visible `<label>`, expected browser fill separation, pre-filled skip, or JS reformatting.            |
| `Site fix`          | Change required in the website's HTML, attributes, iframe policy, or JavaScript.                                                                    |
| `Browser behaviour` | Expected browser separation (for example, keeping payment card fills separate from address fills).                                                  |
| `Check`             | Needs manual confirmation (such as pre-filled values, user edits, or why saving was skipped).                                                       |

## CLI and CI

Run the CLI against a local sample right away (positional HTML pages, Chrome logs, and DOM snapshots are all auto-detected):

```bash
npx --no-install good-form --html samples/broken-autocomplete.html
```

Combine multi-page HTML files, Chrome internals exports, and DOM snapshots in one command. Pass `--url` when you want static files labelled with their route paths instead of local filenames:

```bash
npx --no-install good-form \
  --html step1.html --url https://shop.example/step1 \
  --html step2.html --url https://shop.example/step2

npx --no-install good-form autofill-internals.html password-manager-internals.html dom-snapshot.json
```

In CI or automated coding-agent workflows, filter to site-fixable issues, fail on errors, or emit structured JSON (each finding in top-level `findings[]` includes `sourceFile`, `pageUrl`, CSS `selector`, static HTML `line`, `matchedHtml`, and `fixSnippet`):

```bash
# Fail CI with exit code 2 on any site-fixable error
npx --no-install good-form --html checkout.html --owner site --fail-on error

# Pipe HTML via stdin for scripted checks
cat checkout.html | npx --no-install good-form --html - --format json
```

In Playwright tests, evaluate the snippet from `--print-collector` (or import `DOM_SNAPSHOT_COLLECTOR_SCRIPT` from `@good-form/parsers`) inside `page.evaluate(...)`. If you also capture Chrome DevTools Issues panel form warnings (via CDP `Audits.GenericIssueDetails`), attach them under `devtoolsIssues` in the JSON.

**Exit codes:** `0` = analysis succeeded (and findings are below `--fail-on`, if set); `1` = invalid options, unreadable file, missing marker, or unrecognised input; `2` = filtered findings met or exceeded `--fail-on`.

| Option                      | Description                                                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--html <page.html \| ->`   | Inspect a static HTML file (or `-` for stdin) as a DOM snapshot (repeatable). Positional `.html` pages with `<form>` markup work too.                |
| `--url <url>`               | Page URL label for `--html` or positional HTML inputs (repeatable, paired in order; a single `--url` applies to all static inputs).                  |
| `--print-collector`         | Print the browser JS DOM snapshot collector snippet to stdout.                                                                                       |
| `--format <markdown\|json>` | Output format. Defaults to `markdown`. JSON emits filtered `SessionDiagnosis` (including flat `findings[]`), or `{ diagnosis, diff }` with `--diff`. |
| `--marker <N>`              | Filter Markdown, JSON, and `--fail-on` to marker `N` (`0` is initial capture; `1+` are **Add Marker** clicks). Errors if `N` is missing.             |
| `--diff <A:B>`              | Compare marker `A` against marker `B` (for example `--diff 1:2`).                                                                                    |
| `--severity <list>`         | Filter findings by severity (`error`, `warning`, `info`; comma-separated or repeatable).                                                             |
| `--owner <list>`            | Filter findings by owner (`site`, `browser`, `check`; comma-separated or repeatable).                                                                |
| `--fail-on <level>`         | Exit with code `2` if filtered findings meet `error`, `warning`, or `info`.                                                                          |
| `--include-noise`           | Include hidden, empty, or CAPTCHA-only background forms in Markdown and JSON output.                                                                 |
| `-h`, `--help`              | Show CLI usage help.                                                                                                                                 |

## Advanced: comparing runs with markers

Chrome's **Add Marker** button in `chrome://autofill-internals` splits one export into labelled segments (`Initial capture`, `Marker 1`, `Marker 2`) so you can isolate a flow from background tabs or diff before and after a fix.

1. Open `chrome://autofill-internals` and click **Add Marker** (**Marker 1**).
2. Reproduce the bug (for example, autofill and submit [broken-js-clobber.html](http://127.0.0.1:4174/broken-js-clobber.html)).
3. Click **Add Marker** again (**Marker 2**), then test the fixed form (for example, [address-good.html](http://127.0.0.1:4174/address-good.html)).
4. Click **Download Log** and load the file.

- **In the web app:** **All issues** still shows everything in the file by default. Use the **Marker** dropdown in the toolbar to filter to one marker, or click **Compare markers** for a side-by-side diff.
- **In the CLI:** run `npx --no-install good-form autofill-internals.html --diff 1:2` or filter with `--marker 1`.

## What good-form checks

All 16 diagnostic rules are deterministic and grouped across the five lifecycle stages.

| Stage               | Rule ID                                | Input source                     | What it catches                                                                                                                                                   |
| ------------------- | -------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parsed              | `aborted-form-parsing`                 | Autofill internals               | Chrome skipped parsing (too few recognisable address or payment fields for its built-in guesswork).                                                               |
| Parsed              | `unowned-synthetic-form`               | Any                              | Inputs outside `<form>` merge into one fallback group and lose submit-button context.                                                                             |
| Parsed              | `unlinked-label`                       | DOM / HTML                       | Empty `for=""`, `for` matching `name` or missing `id`, non-labelable target, unlinked `<label>`, or `<label>` used over buttons.                                  |
| Parsed              | `unlabelled-field`                     | DOM / HTML                       | Broken `aria-labelledby` IDs, placeholder-only inputs, or `aria-label` without a visible `<label>`.                                                               |
| Parsed              | `duplicate-field-id`                   | DOM / HTML                       | Duplicate `id` values breaking `<label for>`, ARIA links, and browser field matching.                                                                             |
| Parsed              | `missing-field-name-or-id`             | Any                              | Control sets neither `id` nor `name`, making similar fields indistinguishable across visits and omitting the field from `FormData`.                               |
| Parsed              | `missing-field-name`                   | DOM / HTML                       | Control sets `id` but omits `name`, excluding it from form submission and tying browser field matching to `id`.                                                   |
| Parsed              | `unstable-field-identifier`            | Any                              | Auto-generated `id` or `name` (such as React `useId()` `:r0:`/`«r0»` or UUIDs) breaking Chrome's crowdsourced field matching across visits.                       |
| Parsed              | `duplicate-field-signature`            | Any                              | Multiple non-radio/checkbox controls sharing the same Chrome field signature or duplicate `name`.                                                                 |
| Classified          | `missing-or-unrecognised-autocomplete` | Any                              | Empty `autocomplete=""`, invalid values (`username email`), non-standard aliases (`phone`, `zip`, `cvv`), `off`, or missing standard HTML `autocomplete` values.  |
| Classified          | `heuristic-misfire`                    | Internals logs                   | Numeric OTP/2FA input misclassified as a card CVC, or a login username matching Address email guesswork.                                                          |
| Classified          | `gpm-autocomplete-invariants-broken`   | Password internals or DOM / HTML | Password Manager rules broken (>1 `username`, >1 `current-password`, >2 `new-password`, or password value on a non-password input).                               |
| Parsed / Classified | `devtools-form-issue`                  | DOM snapshot (`devtoolsIssues`)  | Any Chrome DevTools Issues panel form warning not already covered by the rules above.                                                                             |
| Filled              | `field-skipped-on-fill`                | Autofill internals               | Field skipped due to cross-origin iframe policy (`allow="shared-autofill"`), mismatched shipping/billing section, hidden control, user edit, or pre-filled value. |
| Post-fill JS        | `js-clobbered-autofill`                | Autofill internals               | Page JavaScript cleared, shortened (for example a `maxlength="10"` phone field without `tel-national`), or reformatted an autofilled value.                       |
| Saved               | `save-or-import-blocked`               | Internals logs                   | Suppressed autofill suggestions, failing to save a new address, disabled payment card saving, or skipping the save-password prompt.                               |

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

## Development

| Path                   | Package                  | Role                                                                                                      |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `packages/parsers`     | `@good-form/parsers`     | Parsers for Chrome internals exports, DOM/DevTools snapshots, collector snippet, and session correlation. |
| `packages/diagnostics` | `@good-form/diagnostics` | Diagnostic rules, explanations, fix snippets, marker diffing, and Markdown/JSON formatters.               |
| `packages/cli`         | `@good-form/cli`         | Node CLI (`good-form`) for terminal, script, and CI workflows.                                            |
| `apps/web`             | `@good-form/web`         | Client-side Lit + Vite web interface.                                                                     |
| `samples/`             | (none)                   | Five working reference forms, seven broken forms, and a zero-dependency local HTTP server.                |

```bash
npm run check         # Formatting, ESLint, SonarJS, security lint, typecheck, depcruise, build, and tests
npm run format        # Auto-format files with Prettier
npm run lint          # ESLint (TypeScript + JS rules)
npm run lint:sonar    # SonarJS static analysis
npm run lint:security # Security and DOM-sanitisation ESLint rules
npm run depcruise     # Module boundary and dependency checks
npm run build         # Build parsers, diagnostics, cli, and web
npm run typecheck     # Type-check all workspaces
npm test              # Vitest unit tests once
npm run test:coverage # Vitest with V8 coverage report
npm run test:watch    # Vitest in watch mode
npm run audit:node    # Fail on moderate+ npm dependency vulnerabilities
```

## License

Apache 2.0. See [LICENSE](LICENSE).
