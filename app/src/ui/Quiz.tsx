import { useEffect, useRef } from 'preact/hooks';
import * as st from '../store';
import type { QuizMode, QuizState } from '../store';
import { cmd } from '../controller';
import { quizAnswer, quizStart, quizStop } from '../quiz';
import type { Atlas, Structure } from '../data/atlas';
import { Icon } from './icons';

const MODES: [QuizMode, string][] = [['identify', 'Name it'], ['locate', 'Find it'], ['landmark', 'Landmark'], ['nerve', 'Nerve']];

export function QuizPanel() {
  const q = st.quiz.value, a = st.atlas.value;
  if (!a) return null;
  if (!q) return <Summary />;
  return (
    <section class="quiz" aria-label="Quiz">
      <div class="quiz-head">
        <span class="score">{q.score}/{q.total} correct{q.streak > 1 ? ` · ${q.streak} in a row` : ''}</span>
        <button class="icon-btn" onClick={quizStop} aria-label="End quiz" title="End quiz (Esc)"><Icon name="x" size={16} /></button>
      </div>
      <div class="seg small">
        {MODES.map(([k, l]) => <button key={k} class={q.mode === k ? 'on' : ''} onClick={() => quizStart(k)}>{l}</button>)}
      </div>
      {q.repeat && <span class="chip-static warn quiz-repeat">Missed before</span>}
      <Question q={q} a={a} />
      {q.mode !== 'locate' && (
        <div class="choices">
          {q.choices.map((c, i) => {
            const state = q.answered ? (c === q.name ? ' right' : c === q.answered.picked ? ' wrong' : ' dim') : '';
            return <button key={c} class={'choice' + state} disabled={!!q.answered} onClick={() => quizAnswer(c)}><span class="kbd-mini">{i + 1}</span>{c}</button>;
          })}
        </div>
      )}
      {q.answered ? <Feedback q={q} a={a} /> : <p class="fine">Questions come from what is on screen. Narrow it with depth and region.</p>}
    </section>
  );
}

function Question({ q, a }: { q: QuizState; a: Atlas }) {
  if (q.mode === 'locate') return <p class="quiz-q">Click the <b>{q.name}</b>{(a.byId.get(q.target) as Structure).side ? ' (either side)' : ''}.</p>;
  if (q.mode === 'nerve') return <p class="quiz-q">Which nerve supplies the <b>{q.subject}</b>?</p>;
  if (q.mode === 'landmark') return <p class="quiz-q">What is the ringed landmark?</p>;
  return <p class="quiz-q">What is the highlighted structure?</p>;
}

function Feedback({ q, a }: { q: QuizState; a: Atlas }) {
  const ok = q.answered!.correct;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus({ preventScroll: true }), []);
  const m = q.mode === 'landmark' ? undefined : a.study.muscle.get(q.subject);
  const n = q.mode === 'landmark' ? undefined : a.study.nerve.get(q.subject);
  const facts: [string, string | undefined][] = m
    ? [['Nerve', m.nerve.map((x) => x.name + (x.roots ? ` (${x.roots})` : '')).join('; ')], ['Action', m.action], ['Clinical', m.clinical]]
    : n ? [['Motor', n.motor], ['Sensory', n.sensory], ['Lesion', n.injury]]
    : q.mode === 'landmark' ? [['On', (a.byId.get(q.target) as Structure).name]] : [];
  return (
    <>
      <div class={'quiz-fb ' + (ok ? 'ok' : 'bad')} role="status">
        <span>{ok ? 'Correct.' : q.mode === 'locate' ? `That was the ${q.answered!.picked}.` : q.name}</span>
        <button ref={next} class="btn primary" onClick={() => quizStart(q.mode)} title="Next (Enter)">Next</button>
      </div>
      {facts.some(([, v]) => v) && <dl class="quiz-facts">{facts.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </>
  );
}

function Summary() {
  const s = st.quizSummary.value;
  // opening any structure (from this list or the model) hands the space back to the inspector
  if (!s || st.focusNode.value) return null;
  return (
    <section class="quiz" aria-label="Quiz results">
      <div class="quiz-head">
        <span class="quiz-result">{s.score} of {s.total} correct</span>
        <button class="icon-btn" onClick={() => (st.quizSummary.value = null)} aria-label="Close"><Icon name="x" size={16} /></button>
      </div>
      {s.misses.length > 0 ? (
        <>
          <p class="fine">Review what you missed. These come up again in later quizzes until you get them right twice.</p>
          <div class="link-list quiz-misses">
            {s.misses.map((m) => (
              <button key={m.key} class="link-row" onClick={() => cmd.reveal([m.target], m.landmark ?? m.target)}>
                <span class="lr-name">{m.subject}</span>{m.answer && <span class="count">{m.answer}</span>}
              </button>
            ))}
          </div>
        </>
      ) : <p class="fine">Nothing missed.</p>}
    </section>
  );
}
