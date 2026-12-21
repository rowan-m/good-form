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
2. Open [broken-js-clobber.html](http://127.0.0.1:4174/broken-js-clobber.html), autofill an address into **Full name**, and click **Continue**. If you have no saved addresses, tick **Show test addresses** in Chrome DevTools -> **Autofill**.
3. Switch back to `chrome://autofill-internals`, click **Download Log**, and drop the `.html` file onto [http://localhost:5173](http://localhost:5173).
4. **All issues** opens directly on the `js-clobbered-autofill` findings with explanations and copyable fixes. Click **By form** (or **Inspect form**) for the field table and 5-stage lifecycle strip.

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

Chrome internals logs omit `<label>` links and copy `id` into `Name` when `name` is missing. A DOM snapshot catches both and inspects client-rendered SPA modals.

1. Open the page where your form is visible.
2. Copy the collector snippet: click **DOM snapshot snippet** in [http://localhost:5173](http://localhost:5173), or run `npx --no-install good-form --print-collector` and wrap it in `copy(...)`.
3. Paste the snippet into Chrome DevTools **Console** and press Enter (type `allow pasting` first if Chrome prompts you).
4. Click **Paste HTML or JSON** (or **+ Add paired file**) in the web app, or save the clipboard JSON as `dom-snapshot.json` for the CLI.

### Reading the web app

- **All issues (default):** lists every error, warning, and info finding across the file with plain-English explanations, copyable fixes, and severity filters.
- **By form:** shows each form's 5-stage lifecycle (**Parsed**, **Classified**, **Filled**, **Post-fill JS**, **Saved**) and per-field table.
- **Filters and export:** filter by origin or toggle ignored/empty background forms; use **+ Add paired file**, **Copy Markdown**, or **Download JSON** in the top bar.

| Tag                 | Meaning                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ERROR`             | Broken HTML, invalid token, broken Password Manager invariant, blocked fill, or JS clearing a value.       |
| `WARNING`           | Missing semantic hints, unstable IDs, heuristic fallback risk, section mismatch, or JS shortening a value. |
| `INFO`              | Advisory detail such as `aria-label` without a visible `<label>`, pre-filled skip, or JS reformatting.     |
| `Site fix`          | Change required in the website's HTML, attributes, iframe policy, or JavaScript.                           |
| `Browser behaviour` | Expected browser separation (for example, separating card fills from address fills).                       |
| `Check`             | Needs manual confirmation (such as pre-filled values, user edits, or save suppression).                    |

## CLI and CI

Run the CLI against a local sample right away:

```bash
npx --no-install good-form --html samples/broken-autocomplete.html --url https://example.com/checkout
```

Combine Chrome internals exports and a DOM snapshot in one command:

```bash
npx --no-install good-form autofill-internals.html password-manager-internals.html dom-snapshot.json
```

In Playwright tests, evaluate the snippet from `--print-collector` (or import `DOM_SNAPSHOT_COLLECTOR_SCRIPT` from `@good-form/parsers`) inside `page.evaluate(...)`. If you also capture CDP `Audits.GenericIssueDetails` form issues, attach them under `devtoolsIssues` in the JSON.

Successful analyses exit `0`; invalid flags or unreadable files exit `1`. To fail CI on errors, check `totalFindings.error` from `--format json`:

```bash
npx --no-install good-form --html checkout.html --format json | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  process.exit(d.totalFindings.error > 0 ? 1 : 0);
"
```

| Option                      | Description                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `--html <page.html>`        | Inspect a static HTML file directly as a DOM snapshot (repeatable).                            |
| `--url <url>`               | Origin label applied to `--html` inputs (defaults to `file://<path>`).                         |
| `--print-collector`         | Print the browser JS DOM snapshot collector snippet to stdout.                                 |
| `--format <markdown\|json>` | Output format. Defaults to `markdown`. JSON emits the full `SessionDiagnosis`.                 |
| `--marker <N>`              | Filter Markdown output to marker `N` (`0` is initial capture; `1+` are **Add Marker** clicks). |
| `--diff <A:B>`              | Compare marker `A` against marker `B` (for example `--diff 1:2`).                              |
| `--include-noise`           | Include hidden, empty, or CAPTCHA-only background forms in Markdown output.                    |
| `-h`, `--help`              | Show CLI usage help.                                                                           |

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

| Stage               | Rule ID                                | Input source                     | What it catches                                                                                                                                |
| ------------------- | -------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Parsed              | `aborted-form-parsing`                 | Autofill internals               | Chrome aborted parsing (too few recognisable fields for local heuristics).                                                                     |
| Parsed              | `unowned-synthetic-form`               | Any                              | Controls outside `<form>` merge into one synthetic page form and lose submit hints.                                                            |
| Parsed              | `unlinked-label`                       | DOM / HTML                       | Empty `for=""`, `for` matching `name` or missing `id`, non-labelable target, unlinked `<label>`, or `<label>` over buttons.                    |
| Parsed              | `unlabelled-field`                     | DOM / HTML                       | Broken `aria-labelledby` IDs, placeholder-only inputs, or `aria-label` without a visible `<label>`.                                            |
| Parsed              | `duplicate-field-id`                   | DOM / HTML                       | Duplicate `id` values breaking `<label for>`, ARIA links, and field disambiguation.                                                            |
| Parsed              | `missing-field-name-or-id`             | Any                              | Control sets neither `id` nor `name`, collapsing field signatures and omitting it from `FormData`.                                             |
| Parsed              | `missing-field-name`                   | DOM / HTML                       | Control sets `id` but omits `name`, excluding it from submission and tying signatures to `id`.                                                 |
| Parsed              | `unstable-field-identifier`            | Any                              | Generated `id` or `name` (such as React `useId()` `:r0:`/`«r0»` or UUIDs) breaking server predictions.                                         |
| Parsed              | `duplicate-field-signature`            | Any                              | Multiple non-radio/checkbox controls sharing one Chrome signature or duplicate `name`.                                                         |
| Classified          | `missing-or-unrecognised-autocomplete` | Any                              | Empty `autocomplete=""`, invalid tokens (`username email`), non-standard aliases (`phone`, `zip`, `cvv`), `off`, or missing user-data tokens.  |
| Classified          | `heuristic-misfire`                    | Internals logs                   | Numeric OTP/2FA input misclassified as card CVC, or login username matching Address `EMAIL_ADDRESS` heuristics.                                |
| Classified          | `gpm-autocomplete-invariants-broken`   | Password internals or DOM / HTML | Password Manager limits broken (>1 `username`, >1 `current-password`, >2 `new-password`, or password token on non-password input).             |
| Parsed / Classified | `devtools-form-issue`                  | DOM snapshot (`devtoolsIssues`)  | Any CDP DevTools `FormIssues` entry not already covered by the rules above.                                                                    |
| Filled              | `field-skipped-on-fill`                | Autofill internals               | Field skipped due to cross-origin iframe policy (`allow="shared-autofill"`), section mismatch, hidden control, user edit, or pre-filled value. |
| Post-fill JS        | `js-clobbered-autofill`                | Autofill internals               | Site JavaScript cleared, shortened (`maxlength="10"` phone field without `tel-national`), or reformatted an autofilled value.                  |
| Saved               | `save-or-import-blocked`               | Internals logs                   | Suppressed autofill suggestions, failed address profile import, disabled card upload, or Password Manager save drop.                           |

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
