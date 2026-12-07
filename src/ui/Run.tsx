import { useEffect, useReducer, useRef, type FocusEvent } from 'react';
import { checkAnswer } from '../lib/answer';
import { makeOptions, type Choices } from '../lib/distractors';
import { explain } from '../lib/explain';
import { fmtMs, show } from '../lib/format';
import { createSource } from '../lib/session';
import { loadSessions, saveSession } from '../lib/storage';
import { SessionDetail } from './SessionDetail';
import type { DrillConfig, Problem, ProblemRecord, SessionRecord, Settings } from '../lib/types';

interface Props {
  config: DrillConfig;
  settings: Settings;
  onExit: () => void;
  onRestart: () => void;
}

interface Game {
  next: () => Problem | null;
  phase: 'run' | 'done';
  cur: Problem | null;
  choices: Choices | null;
  shownAt: number;
  input: string;
  records: ProblemRecord[];
  correct: number;
  wrong: number;
  skipped: number;
  /** Previous question, for the one-line feedback under the input. */
  last: ProblemRecord | null;
  /** Learn mode: the question just answered, shown with its worked steps. */
  review: { rec: ProblemRecord; steps: string[] } | null;
  start: number;
  elapsedMs: number;
  result: SessionRecord | null;
  previousBest: number | null;
  saveError: string | null;
}

const scoreOf = (config: DrillConfig, g: Pick<Game, 'correct' | 'wrong'>): number =>
  config.mode === 'zetamac' ? g.correct : g.correct + config.penalty * g.wrong;

export function Run({ config, settings, onExit, onRestart }: Props) {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const inputRef = useRef<HTMLInputElement>(null);
  const gref = useRef<Game | null>(null);
  if (!gref.current) {
    const next = createSource(config);
    const cur = next();
    gref.current = {
      next,
      phase: cur ? 'run' : 'done',
      cur,
      choices: cur && config.input === 'mcq' ? makeOptions(cur) : null,
      shownAt: performance.now(),
      input: '',
      records: [],
      correct: 0,
      wrong: 0,
      skipped: 0,
      last: null,
      review: null,
      start: performance.now(),
      elapsedMs: 0,
      result: null,
      previousBest: null,
      saveError: null,
    };
  }
  const g = gref.current;
  const isLearn = config.mode === 'learn';
  const untimed = config.timeLimit === null && config.questionCount === null;
  const checkOpts = { requireLowestTerms: settings.requireLowestTerms };

  const finish = () => {
    if (g.phase === 'done') return;
    g.phase = 'done';
    g.cur = null;
    const elapsed = (performance.now() - g.start) / 1000;
    const durationSec = config.timeLimit !== null ? Math.min(elapsed, config.timeLimit) : elapsed;
    g.elapsedMs = durationSec * 1000;
    const attempted = g.correct + g.wrong;
    if (g.records.length > 0) {
      const prior = loadSessions().filter((s) => s.presetId === config.presetId);
      g.previousBest = prior.length ? Math.max(...prior.map((s) => s.score)) : null;
      const session: SessionRecord = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        date: new Date().toISOString(),
        mode: config.mode,
        presetId: config.presetId,
        presetName: config.presetName,
        settings: {
          input: config.input,
          autoSubmit: config.autoSubmit,
          timeLimit: config.timeLimit,
          questionCount: config.questionCount,
          penalty: config.penalty,
          allowSkip: config.allowSkip,
          missingRate: config.missingRate,
          mix: config.fixed ? [] : config.mix,
        },
        score: scoreOf(config, g),
        correct: g.correct,
        wrong: g.wrong,
        skipped: g.skipped,
        attempted,
        accuracy: attempted ? g.correct / attempted : 0,
        durationSec: Math.round(durationSec * 10) / 10,
        problems: g.records,
      };
      g.result = session;
      try {
        saveSession(session);
      } catch (e) {
        g.saveError = e instanceof Error ? e.message : 'Could not save this session.';
      }
    }
    bump();
  };

  const advance = () => {
    g.review = null;
    g.input = '';
    if (config.questionCount !== null && g.records.length >= config.questionCount) return finish();
    const p = g.next();
    if (!p) return finish();
    g.cur = p;
    g.choices = config.input === 'mcq' ? makeOptions(p) : null;
    g.shownAt = performance.now();
    bump();
  };

  /** Record an answer (or a skip) for the current problem and move on. */
  const answer = (user: string, correct: boolean, skipped = false) => {
    const p = g.cur;
    if (!p || g.phase !== 'run' || g.review) return;
    const rec: ProblemRecord = {
      p: p.text,
      t: p.type,
      o: p.op,
      b: p.bucket,
      a: p.answerText,
      f: p.form,
      u: user.trim(),
      c: correct ? 1 : 0,
      ms: Math.round(performance.now() - g.shownAt),
    };
    if (skipped) rec.s = 1;
    if (p.missing) rec.m = 1;
    g.records.push(rec);
    if (skipped) g.skipped++;
    else if (correct) g.correct++;
    else g.wrong++;
    g.last = rec;
    if (isLearn) {
      g.review = { rec, steps: explain(p) };
      bump();
      return;
    }
    advance();
  };

  const onInput = (raw: string) => {
    if (g.phase !== 'run' || g.review || !g.cur) return;
    const v = raw.replace(/[^0-9./\- ,%+−]/g, '');
    g.input = v;
    if (config.autoSubmit && checkAnswer(g.cur, v, checkOpts)) return answer(v, true);
    bump();
  };

  const escape = () => {
    if (g.phase === 'done') {
      // An untimed run was ended with Esc, so a second Esc must leave rather than start another.
      if (isLearn || untimed) onExit();
      else onRestart();
      return;
    }
    // Untimed sessions have no natural end, so Esc finishes and saves them.
    // Leaving a timed or fixed-length run early discards it so it can't skew the history.
    if ((isLearn || untimed) && g.records.length > 0) finish();
    else onExit();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      e.preventDefault();
      escape();
      return;
    }
    if (g.phase === 'done') {
      if (key === 'r') {
        e.preventDefault();
        onRestart();
      } else if (key === 'm') {
        e.preventDefault();
        onExit();
      }
      return;
    }
    if (g.review) {
      if (key === 'enter' || key === ' ') {
        e.preventDefault();
        advance();
      }
      return;
    }
    if (!g.cur) return;
    if (isLearn && (key === '?' || key === 'h')) {
      e.preventDefault();
      return answer('', false, true);
    }
    if (key === 's' && config.allowSkip) {
      e.preventDefault();
      return answer('', false, true);
    }
    if (config.input === 'mcq') {
      const i = ['1', '2', '3', '4'].indexOf(e.key);
      if (i >= 0 && g.choices) {
        e.preventDefault();
        answer(g.choices.options[i].text, i === g.choices.correctIndex);
      }
      return;
    }
    if (key === 'enter') {
      e.preventDefault();
      if (config.autoSubmit) return; // Zetamac-style: only a correct value moves on
      if (g.input.trim() === '') {
        if (config.allowSkip) answer('', false, true);
        return;
      }
      answer(g.input, checkAnswer(g.cur, g.input, checkOpts));
    }
  };

  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const escapeRef = useRef(escape);
  escapeRef.current = escape;
  const lastPointer = useRef(-Infinity);

  /**
   * Keyboard extensions such as Vimium swallow Esc while a text box has focus and blur the box
   * instead, so the page never sees the key. A blur that was not caused by a click, by Tab or by
   * switching windows is therefore treated as Esc. For the same reason a text box keeps focus on
   * every run screen: those extensions only leave digit and letter keys alone while typing.
   */
  const onSinkBlur = (e: FocusEvent<HTMLInputElement>) => {
    const byKeyboard =
      e.relatedTarget === null && document.hasFocus() && performance.now() - lastPointer.current > 400;
    window.setTimeout(() => {
      if (byKeyboard) escapeRef.current();
      inputRef.current?.focus();
    }, 0);
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyRef.current(e);
    const pointer = () => (lastPointer.current = performance.now());
    window.addEventListener('keydown', handler);
    window.addEventListener('pointerdown', pointer, true);
    const timer = window.setInterval(() => {
      const game = gref.current!;
      if (game.phase !== 'run') return;
      game.elapsedMs = performance.now() - game.start;
      if (config.timeLimit !== null && game.elapsedMs >= config.timeLimit * 1000) finishRef.current();
      else bump();
    }, 100);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('pointerdown', pointer, true);
      window.clearInterval(timer);
    };
  }, [config.timeLimit]);

  // Focus never leaves the answer box (or the hidden key box on other screens).
  useEffect(() => {
    inputRef.current?.focus();
  });
  const keySink = (
    <input ref={inputRef} className="key-sink" type="text" value="" onChange={() => {}} onBlur={onSinkBlur} aria-hidden="true" tabIndex={-1} autoFocus />
  );

  const sep = settings.separators;
  const describe = (r: ProblemRecord) => `${show(r.p, sep)}  →  ${show(r.a, sep)}`;

  // ---------- end screen ----------
  if (g.phase === 'done') {
    const r = g.result;
    const score = scoreOf(config, g);
    const isBest = g.previousBest !== null && score > g.previousBest;
    return (
      <div className="run">
        {keySink}
        <div className="done">
          <div>
            <div className="muted">{config.presetName}</div>
            <div className="score-big">{score}</div>
            <div className="muted">
              {config.mode === 'zetamac' ? 'problems solved' : config.penalty ? `net score (+1 correct, ${config.penalty} wrong)` : 'correct'}
              {g.previousBest !== null && (
                <> · {isBest ? <span className="good">new best (was {g.previousBest})</span> : `best ${g.previousBest}`}</>
              )}
            </div>
          </div>
          <div className="again">
            <button className="btn primary big" onClick={onRestart}>
              Start again
            </button>
            <span className="muted">
              {isLearn || untimed ? (
                <><kbd>R</kbd> start again · <kbd>Esc</kbd> or <kbd>M</kbd> menu</>
              ) : (
                <><kbd>Esc</kbd> or <kbd>R</kbd> start again · <kbd>M</kbd> menu</>
              )}
            </span>
            <button className="btn" onClick={onExit}>
              Menu
            </button>
          </div>
          {!r && <p className="muted">Nothing answered, so this run was not saved.</p>}
          {g.saveError && <p className="bad">{g.saveError}</p>}
          {r && <SessionDetail session={r} sep={sep} />}
        </div>
      </div>
    );
  }

  // ---------- running ----------
  const remaining = config.timeLimit !== null ? Math.max(0, config.timeLimit - g.elapsedMs / 1000) : null;
  const clock = remaining !== null ? Math.ceil(remaining) : Math.floor(g.elapsedMs / 1000);
  const clockText = `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`;
  const qNumber = g.records.length + (g.review ? 0 : 1);
  const p = g.cur!;

  return (
    <div className="run">
      <div className="run-top">
        <div>
          <div className="label">{remaining !== null ? 'Time left' : 'Elapsed'}</div>
          <div className="timer">{clockText}</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div className="label">{config.presetName}</div>
          <div className="muted">
            {config.questionCount !== null ? `Question ${Math.min(qNumber, config.questionCount)} / ${config.questionCount}` : `Question ${qNumber}`}
          </div>
        </div>
        <div>
          <div className="label" style={{ textAlign: 'right' }}>Score</div>
          <div className="score">{scoreOf(config, g)}</div>
        </div>
      </div>

      <div className="run-mid">
        <div className="problem">{show(p.text, sep)}</div>

        {config.input === 'typed' ? (
          <input
            ref={inputRef}
            className="answer-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Answer"
            value={g.input}
            onChange={(e) => onInput(e.target.value)}
            onBlur={onSinkBlur}
            autoFocus
          />
        ) : (
          <div className="options">
            {keySink}
            {g.choices!.options.map((o, i) => (
              <button key={i} className="option" onClick={() => answer(o.text, i === g.choices!.correctIndex)}>
                <kbd>{i + 1}</kbd>
                <span>{show(o.text, sep)}</span>
              </button>
            ))}
          </div>
        )}

        {g.review ? (
          <div className="steps">
            <div className={`verdict ${g.review.rec.c ? 'good' : 'bad'}`}>
              {g.review.rec.s ? 'Answer' : g.review.rec.c ? 'Correct' : `Not quite (you typed ${show(g.review.rec.u, sep)})`}: {show(g.review.rec.a, sep)}
              <span className="muted small"> · {fmtMs(g.review.rec.ms)}</span>
            </div>
            {g.review.steps.map((line, i) => (
              <div key={i} className="line">{show(line, sep)}</div>
            ))}
            <div className="muted small">
              <kbd>Enter</kbd> next problem
            </div>
          </div>
        ) : (
          <div className="feedback">
            {config.feedback && g.last && (
              <span className={g.last.c ? 'good' : 'bad'}>
                {g.last.s ? 'skipped' : g.last.c ? '✓' : '✗'} {describe(g.last)}
                {!g.last.c && !g.last.s && ` (you: ${show(g.last.u, sep)})`}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="run-foot">
        {config.input === 'mcq' && <span><kbd>1</kbd>–<kbd>4</kbd> choose</span>}
        {config.input === 'typed' && !config.autoSubmit && !g.review && <span><kbd>Enter</kbd> submit</span>}
        {config.input === 'typed' && config.autoSubmit && <span>advances when correct</span>}
        {p.form === 'frac' && config.input === 'typed' && <span>answer as a fraction, e.g. 3/4</span>}
        {p.approx && config.input === 'typed' && <span>3 decimal places</span>}
        {isLearn && !g.review && <span><kbd>?</kbd> show me</span>}
        {config.allowSkip && !isLearn && <span><kbd>S</kbd> skip</span>}
        <button className="link" onClick={escape}>
          <kbd>Esc</kbd> {(isLearn || untimed) ? 'finish' : 'quit (not saved)'}
        </button>
      </div>
    </div>
  );
}
