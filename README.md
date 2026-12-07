# Mental Math

A local, keyboard-only trainer for trading-firm arithmetic tests. It replicates Zetamac for benchmarking and adds the things Zetamac does not cover: decimals, fractions, mismatched-length add/subtract, bigger multiplication, percentages and missing-operand questions.

No backend and no accounts. Everything is stored in your browser's localStorage.

## Run it

```
npm install
npm run dev
```

Open the URL Vite prints (normally http://localhost:5173).

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the generator, answer-checking, worked-steps and stats tests (Vitest) |
| `npm run build` | Type-checks and builds a static bundle into `dist/` |
| `npm run preview` | Serves the built bundle |

Needs Node 20.19 or newer.

## Modes

| Tab | What it is |
| --- | --- |
| **Zetamac** | Replica of Zetamac. Default is add (2-100)+(2-100), subtraction as addition reversed, multiply (2-12)x(2-100), division as multiplication reversed, 120 seconds. Auto-submits when the typed value is correct, no penalty, score = problems solved. Durations 30/60/120/180/300s. Ships Default, Stage 1 to 4 and M1 to M3; edit the ranges and save your own. |
| **Optiver** | "80 in 8" simulation, plus a Flow Traders "60 in 6" preset. Integers, decimals and fractions in all four operations, about 28% missing-operand. Default is multiple choice, +1 / -1, no skip, no going back. Toggles: typed answers, penalty -1 / -2 / 0, allow skip. |
| **Custom** | Any mix of problem types with weights and per-type settings, typed or multiple choice, time limit or question count, penalty, skip, missing-operand percentage. Save as a named preset. |
| **Learn** | Untimed. After each answer (or on `?`) it shows the left-to-right steps. |
| **Weak spots** | Adaptive drill weighted toward the skills and specific facts where you are slowest or least accurate. |
| **Stats** | Today's summary, score-over-time chart with trend line per preset, breakdown by type and operation (slowest first), recent mistakes with a re-drill button, CSV export. Click a run under Recent sessions to see its problems, a chart of time per problem (click a bar to list those problems) and a per-operation breakdown; the same view appears at the end of every run. |
| **Settings** | Dark/light theme, thousands separators, lowest-terms rule, JSON backup export/import, clear history. |

### Auto-save to a folder (Google Drive)

While the app is running with `npm run dev`, it writes your whole history to a folder on disk after every run and on every page load. If Google Drive for desktop is installed, the folder defaults to `My Drive/mentalmath`, so the files are backed up and an assistant with access to your Drive (for example Claude with the Google Drive connector) can read them.

| File | Contents |
|---|---|
| `mentalmath-summary.md` | Progress report: scores grouped by `settings_id` with trend, last 14 days, time and accuracy by problem type, weakest skills, recent runs, recent mistakes |
| `mentalmath-sessions.csv` | One row per run, including `auto_submit`, `settings_json` (the exact problem mix, ranges and rules) and `settings_id` (a short hash of that JSON; equal ids mean identical settings) |
| `mentalmath-problems.csv` | One row per problem, with time taken |
| `mentalmath-backup.json` | Full backup, importable from Settings |

- The folder is set in `sync.local.json` in the project root (`{ "dir": "/path/to/folder" }`); the file is created on the first save. Edit `dir` to save somewhere else.
- Only one browser is saved. If you open the app in a second browser, Settings shows a button to save from that one instead.
- Settings shows where the files go and when they were last written, with a "Save now" button.
- The files mirror the browser: clearing history in Settings empties them on the next save.

## Keys

| Where | Key | Action |
| --- | --- | --- |
| Setup pages | `Enter` | Start the selected drill |
| Typed run | digits, `.`, `/`, `-` | Type the answer; focus stays in the answer box |
| Typed run | `Enter` | Submit (ignored in auto-submit runs, which advance on their own) |
| Multiple choice | `1` to `4` | Pick an option |
| Any run with skip on | `S` | Skip (scores 0). In typed runs `Enter` on an empty box also skips |
| Learn | `?` or `H` | Show the steps without answering |
| Learn | `Enter` | Next problem after the steps are shown |
| Any run | `Esc` | Timed or fixed-length run: quit without saving. Untimed run: finish and save |
| End screen | `Esc` or `R` | Start again (after an untimed run, `Esc` goes back to the menu instead) |
| End screen | `M` | Back to the menu |

Keyboard extensions such as Vimium take over `Esc`, digits and letters on normal pages. The run screen works around this by keeping a text box focused, so the keys above still work. There is also a clickable `Esc` link at the bottom of every run.

## Typing answers

- Equivalent decimal forms are accepted: `0.5`, `.5` and `0.50` are the same.
- Negative answers: `-12`. A trailing `%` is optional on percentage answers.
- Fractions: `3/4`. Mixed numbers work too (`1 1/6` for `7/6`). Fraction questions must be answered as a fraction, and by default it must be in lowest terms (turn that off in Settings).
- Repeating decimals are always given to 3 places, rounded (`2/3` is `0.667`). The truncated form (`0.666`) is accepted as well.

## Data

- Sessions, your presets and settings live in localStorage under keys starting with `mm.`. Clearing site data for localhost deletes them, so export a JSON backup from Settings now and then.
- **Export sessions CSV** (Stats) gives one row per session for pasting into a Google Sheet. **Export problems CSV** gives one row per question. Fraction answers such as `3/4` may be read as dates by Sheets; format those columns as plain text before pasting if you need them.
- Importing a backup merges by id, so importing the same file twice does not duplicate anything.
- localStorage holds roughly 5 MB. If it fills up, the oldest sessions keep their summary (score, accuracy, duration) but lose their per-question detail.

## How answers are kept correct

All arithmetic is exact: every value is a fraction of two integers (`src/lib/rat.ts`), so there is no floating point in generation or checking.

The tests (`src/lib/__tests__`) generate 1,000 problems for each type and variant from a seeded random generator and, for each one:

- re-derive the answer from the problem text with a separate BigInt checker that shares no code with the app,
- check ranges, the "no trivial problems" rules, decimal places, and that fractions are in lowest terms,
- build the multiple-choice options and check there are four, all distinct, exactly one correct, none equal to the answer, and that the correct position is spread evenly.

They also cover every shipped preset, no-repeat within a session, answer parsing, the worked steps (every `a op b = c` in a generated explanation is verified), stats and CSV.

## Layout

```
src/lib/rat.ts          exact fractions
src/lib/generate.ts     problem generators for every type
src/lib/distractors.ts  multiple-choice options built from realistic mistakes
src/lib/answer.ts       parsing and checking typed answers
src/lib/explain.ts      left-to-right worked steps
src/lib/presets.ts      shipped presets and mixes
src/lib/session.ts      weighted, non-repeating problem stream
src/lib/stats.ts        history series, trend, breakdown, weak spots, CSV
src/lib/storage.ts      localStorage, backup export/import
src/ui/                 React screens (Run.tsx is the game itself)
```
