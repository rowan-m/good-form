# good-form

`good-form` is a local web app and CLI for diagnosing HTML form, accessibility, Chrome Autofill, and Chrome Password Manager failures on any website. It checks exported `chrome://autofill-internals` logs, `chrome://password-manager-internals` logs, live DOM snapshots, and static HTML, then explains each failure in plain English with copyable HTML or JavaScript fixes. Everything runs locally in your browser or Node.js, so no form data or logs leave your machine.

## Setup

You need **Node.js 22.13 or newer** (tested in CI on Node 24) and **desktop Chrome** if you want to capture live browser internals logs. Static HTML and DOM snapshot checks run in Node alone.

`good-form` is not yet published to npm. Clone the repository, install dependencies, and build the workspace packages from source:

```bash
git clone https://github.com/rowan-m/good-form.git
cd good-form
npm install
npm run build
```

When running the CLI from inside the cloned repo, use `npx --no-install good-form` (or `node packages/cli/dist/index.js`). Always include `--no-install` with `npx`: an unrelated `good-form` package exists on npm, so `--no-install` guarantees `npx` runs your local workspace build. To install a global `good-form` command that works from any directory, run `npm link` inside `packages/cli`.

## Try the interactive demo (5 minutes)

The fastest way to see how `good-form` works is to run the local web app alongside the bundled sample forms and capture a real before-and-after autofill failure in Chrome.

1. Start the local web app in one terminal (runs at `http://localhost:5173`):

   ```bash
   npm run dev
   ```

2. Start the bundled sample forms server in a second terminal (runs at `http://127.0.0.1:4174/`):

   ```bash
   npm run samples
   ```

   The sample server handles `POST /submitted` with a `303` redirect so Chrome observes a real navigation and triggers save/import logic.

3. Open `chrome://autofill-internals` in a normal (non-Incognito) desktop Chrome tab. Leave **Display PII** unchecked so personal values stay scrubbed in the export.
4. Click **Add Marker** in `chrome://autofill-internals` to start **Marker 1**.
5. Open `http://127.0.0.1:4174/broken-js-clobber.html` in a second tab. Click into the **Full name** field, accept an autofill address suggestion, and click **Continue**. Notice that JavaScript clears the phone field and trims the postal code to three characters.
   - If your Chrome profile has no saved addresses, open Chrome DevTools -> **Autofill** panel and tick **Show test addresses**.
6. Switch back to `chrome://autofill-internals` and click **Add Marker** again to start **Marker 2**.
7. Open `http://127.0.0.1:4174/address-good.html`, autofill the same address, and click **Continue**.
8. Return to `chrome://autofill-internals`, click **Download Log**, and drag the saved `.html` file onto `http://localhost:5173`.
9. In `good-form`, select **Marker 1** and click `broken-js-clobber-form` to see the `js-clobbered-autofill` findings under **Post-fill JS**. Click **Compare markers** to diff Marker 1 against Marker 2 and confirm the issues clear on the working form.

Browse `http://127.0.0.1:4174/` to test the rest of the five clean reference forms and seven broken forms, including `broken-password-manager.html` (capture with `chrome://password-manager-internals`), `broken-fill-skips.html`, and `broken-labels-and-ids.html` (best paired with a DOM snapshot).

## Capture a failure on your own site

Choose what to capture based on the failure you are seeing. You can load one file on its own or combine multiple files into a single correlated session.

| Failure you are observing                                        | What to capture                                             |
| ---------------------------------------------------------------- | ----------------------------------------------------------- |
| Address or card will not fill, skips fields, or JS clears values | `chrome://autofill-internals` export + DOM snapshot         |
| Password Manager will not offer, fill, or save credentials       | `chrome://password-manager-internals` export + DOM snapshot |
| Broken labels, missing `name`/`id`, or form inside an SPA modal  | DOM snapshot (or `--html` for static pages)                 |

### 1. Capture live Chrome internals logs

Static HTML checks cannot see Chrome's field-classification heuristics, cross-origin iframe blocks, section mismatches, post-fill JavaScript clearing values, or suppressed save prompts. Capture Chrome's internals logs while reproducing the bug:

1. **Open the internals tab first**, before loading or interacting with your site. Chrome only records events while the internals tab is open, so opening it after reproducing a bug produces an empty log. Use a normal (non-Incognito) tab because Incognito disables or alters autofill and save prompts.
   - Use `chrome://autofill-internals` for addresses, contact details, OTP codes, and payment cards.
   - Use `chrome://password-manager-internals` for sign-in, sign-up, and password change flows.
   - Keep **Display PII** unchecked so personal data remains stripped from the export.
2. **Click Add Marker** right before reproducing the issue so `good-form` isolates your flow from background browser activity. To verify a fix in the same log, click **Add Marker** again before re-testing.
3. **Interact with the form as a real user.** Open your page (and open any modal, drawer, or checkout step that renders the form), click into an input, accept an autofill suggestion, and submit the form so **Filled**, **Post-fill JS**, and **Saved** stages are recorded.
4. **Click Download Log** to save the `.html` export, then drop it onto `http://localhost:5173` (or pass it to the CLI).

### 2. Pair a DOM snapshot (recommended for SPAs, modals, and labels)

Chrome's internals logs hide two common markup bugs: Chrome copies `id` into the logged `Name` field when `name` is missing, and it does not record whether `<label>` elements are programmatically linked. Pairing a DOM snapshot catches both and inspects the live DOM of client-rendered apps.

1. Open the page in Chrome and navigate to the exact state where the form is visible (for example, open a sign-in modal or expand the shipping step).
2. Copy the collector snippet:
   - **In the web app (`npm run dev`):** Click **DOM snapshot snippet** in the left-hand guide card. This copies the self-contained script wrapped in `copy(...)`.
   - **In the CLI:** Run `npx --no-install good-form --print-collector` and wrap the output in `copy(...)`.
3. Open Chrome DevTools **Console** on your form tab, paste the snippet, and press Enter.
   - On your first paste into DevTools Console, Chrome may ask you to type `allow pasting` and press Enter before pasting.
4. Load the copied JSON into `good-form`:
   - **In the web app:** Click **Paste HTML or JSON** (or **+ Add paired file** if you already loaded an internals `.html` export), paste the JSON, and click **Analyse pasted HTML**.
   - **In the CLI:** Save the clipboard JSON as `dom-snapshot.json` and pass it alongside your internals export:

   ```bash
   npx --no-install good-form autofill-internals.html password-manager-internals.html dom-snapshot.json
   ```

## Reading the results

### In the web app (`npm run dev`)

After loading one or more files, the interface organises your capture by marker and form:

- **Marker pills and Compare markers (top toolbar):** Switch between `Initial capture`, `Marker 1`, `Marker 2`, and so on. Click **Compare markers** when you have two or more markers to see resolved, remaining, and newly introduced findings side-by-side.
- **Origin filter and ignored forms:** Filter to a single site if your internals log captured other tabs. Hidden, empty, or CAPTCHA-only background forms are hidden by default; tick **Show ignored / empty forms** to inspect them.
- **Forms list and lifecycle strip:** Pick a form on the left to view its 5-stage lifecycle strip (**Parsed**, **Classified**, **Filled**, **Post-fill JS**, **Saved**) and any form-level issues above the table.
- **Fields table and fix drawer:** Click any form-level issue or field row to open the details drawer with severity and ownership badges, a plain-English root cause, a copyable HTML or JavaScript fix, reference docs, and expandable raw Chrome log entries.
- **Exporting and pairing (top-right bar):** Click **+ Add paired file** to merge a DOM snapshot or second internals export into the active session, **Copy Markdown** to paste a summary into a bug or PR, or **Download JSON** for structured output.

### In the CLI

Try the CLI immediately against one of the bundled broken sample forms:

```bash
npx --no-install good-form --html samples/broken-autocomplete.html --url https://example.com/checkout
```

The CLI prints a Markdown report with finding counts, per-form lifecycle strips, actionable fixes, and a field summary table:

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
  <input name="email" type="email" autocomplete="username" />
  ```
  Docs: https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/autocomplete

| Field                                 | HTML hint                     | Chrome guess          | Fill outcome  |
| ------------------------------------- | ----------------------------- | --------------------- | ------------- |
| Email (autocomplete="username email") | autocomplete="username email" | DOM: email            | Not triggered |
| Password (autocomplete="off")         | autocomplete="off"            | DOM: current-password | Not triggered |
````

### Lifecycle stages, severities, and ownership tags

Each form reports five stages in order: **Parsed**, **Classified**, **Filled**, **Post-fill JS**, and **Saved**. Stages that require browser runtime logs show `Not triggered`, `No fill recorded`, or `Not submitted` when you only pass a DOM snapshot or `--html`.

| Tag                 | Meaning                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ERROR`             | Broken HTML, invalid token, broken Password Manager invariant, blocked fill, or JS clearing a value.       |
| `WARNING`           | Missing semantic hints, unstable IDs, heuristic fallback risk, section mismatch, or JS shortening a value. |
| `INFO`              | Advisory detail such as `aria-label` without a visible `<label>`, pre-filled skip, or JS reformatting.     |
| `Site fix`          | Change required in the website's HTML, attributes, iframe policy, or JavaScript.                           |
| `Browser behaviour` | Expected browser separation (for example, Chrome separating credit card fills from address fills).         |
| `Check`             | Needs manual confirmation (such as pre-filled values, user-modified fields, or save suppression).          |

## CLI and automation workflows

### Check static HTML or a local dev server

Inspect a local HTML file or a server-rendered page without opening Chrome (pass `--url` so findings report the real origin instead of `file://`):

```bash
curl -sL http://localhost:3000/checkout -o checkout.html
npx --no-install good-form --html checkout.html --url http://localhost:3000/checkout
```

### Diff before and after a fix

Compare marker 1 against marker 2 inside one Chrome internals export:

```bash
npx --no-install good-form autofill-internals.html --diff 1:2
```

### Automate in Playwright and CI

In Playwright tests, evaluate the snippet from `--print-collector` (or import `DOM_SNAPSHOT_COLLECTOR_SCRIPT` from `@good-form/parsers`) inside `page.evaluate(...)`, write the object to `dom-snapshot.json`, and run the CLI. If your harness also captures Chrome DevTools Protocol `Audits.GenericIssueDetails` form issues, attach them under the optional `devtoolsIssues` array in `dom-snapshot.json`; `good-form` deduplicates them against native DOM checks and surfaces any remaining entries as `devtools-form-issue`.

Successful analyses always exit `0` (even when errors or warnings are found), while invalid flags, unreadable files, or missing markers exit `1`. To fail a CI job on errors, read `totalFindings.error` from `--format json`:

```bash
npx --no-install good-form --html checkout.html --format json | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  process.exit(d.totalFindings.error > 0 ? 1 : 0);
"
```

Note that `--format json` always emits the full `SessionDiagnosis` object (plus `diff` when `--diff` is passed); `--marker` and `--include-noise` filter Markdown output only.

### CLI options reference

```text
Usage: good-form <input1> [input2 ...] [options]
```

Positional arguments accept any combination of `chrome://autofill-internals` HTML exports, `chrome://password-manager-internals` HTML exports, and `good-form-dom-snapshot` JSON files.

| Option                      | Description                                                                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `--html <page.html>`        | Inspect a static HTML file directly as a DOM snapshot (repeatable).                                         |
| `--url <url>`               | URL or origin label applied to static `--html` inputs (defaults to `file://<path>`).                        |
| `--print-collector`         | Print the self-contained browser JS DOM snapshot collector snippet to stdout.                               |
| `--format <markdown\|json>` | Output format. Defaults to `markdown`.                                                                      |
| `--marker <N>`              | Filter Markdown output to marker index `N` (`0` is initial capture; `1+` match **Add Marker** clicks).      |
| `--diff <A:B>`              | Compare marker `A` against marker `B` (for example `--diff 1:2`) for resolved, remaining, and new findings. |
| `--include-noise`           | Include hidden, empty, or CAPTCHA-only background forms in Markdown output (hidden by default).             |
| `-h`, `--help`              | Show CLI usage help.                                                                                        |

## What good-form checks

All 16 diagnostic rules are deterministic and grouped across the five lifecycle stages.

| Stage               | Rule ID                                | Input source                     | What it catches                                                                                                                                |
| ------------------- | -------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Parsed              | `aborted-form-parsing`                 | Autofill internals               | Chrome aborted parsing (for example, too few recognisable fields for local heuristics).                                                        |
| Parsed              | `unowned-synthetic-form`               | Any                              | Controls outside a `<form>` merge into one synthetic page form and lose submit hints.                                                          |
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
| Post-fill JS        | `js-clobbered-autofill`                | Autofill internals               | Site JavaScript cleared, shortened (for example, `maxlength="10"` phone field without `tel-national`), or reformatted an autofilled value.     |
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

## Packages and development

| Path                   | Package                  | Role                                                                                                                    |
| ---------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `packages/parsers`     | `@good-form/parsers`     | TypeScript parsers for Chrome internals exports, DOM/DevTools snapshots, collector snippet, and session correlation.    |
| `packages/diagnostics` | `@good-form/diagnostics` | Deterministic diagnostic rules, plain-English explanations, fix snippets, marker diffing, and Markdown/JSON formatters. |
| `packages/cli`         | `@good-form/cli`         | Node CLI (`good-form`) for terminal, script, and CI workflows.                                                          |
| `apps/web`             | `@good-form/web`         | Client-side Lit + Vite web interface.                                                                                   |
| `samples/`             | (none)                   | Five clean reference forms, seven broken forms, and a zero-dependency local HTTP server.                                |

Run verification checks from the repository root:

```bash
npm run check         # Run formatting, ESLint, SonarJS, security lint, typecheck, depcruise, build, and tests
npm run format        # Auto-format files with Prettier
npm run lint          # Run ESLint (TypeScript + JS rules)
npm run lint:sonar    # Run SonarJS static analysis
npm run lint:security # Run security and DOM-sanitisation ESLint rules
npm run depcruise     # Validate module boundaries and dependency rules
npm run build         # Build parsers, diagnostics, cli, and web
npm run typecheck     # Type-check all workspaces
npm test              # Run Vitest unit tests once
npm run test:coverage # Run Vitest with V8 coverage report
npm run test:watch    # Run Vitest in watch mode
npm run audit:node    # Fail on moderate+ npm dependency vulnerabilities
```

## License

Apache 2.0. See [LICENSE](LICENSE).
