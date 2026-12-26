import { useEffect, useRef } from 'preact/hooks';
import { effect } from '@preact/signals';
import * as st from '../store';
import { initController, insets, viewer } from '../controller';
import { quizStart, quizStop } from '../quiz';
import { loadAtlas } from '../data/atlas';
import { LayersPanel } from './LayersPanel';
import { Inspector } from './Inspector';
import { Toolbar } from './Toolbar';
import { SearchPalette } from './Search';
import { Tooltip, ContextMenu, Toast, Loader, Help, Compass, Logo } from './Overlays';
import { QuizPanel } from './Quiz';
import { Icon } from './icons';

export function App() {
  const vp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        st.loadState.value = { progress: 0.02, label: 'atlas', done: false };
        const atlas = await loadAtlas();
        if (cancelled) return;
        st.atlas.value = atlas;
        const viewer = initController(vp.current!, atlas);
        st.applyDepth('superficial');
        let shown = false;
        await viewer.load(atlas, (p, label) => {
          st.loadState.value = { progress: p, label: prettySystem(label), done: shown };
          // reveal the app once the bones and muscles are in; the rest streams in
          if (!shown && p > 0.43) {
            shown = true;
            st.loadState.value = { progress: p, label, done: true };
          }
        });
        st.loadState.value = { progress: 1, label: '', done: true };
        backgroundDone.value = true;
      } catch (e) {
        console.error(e);
        st.loadState.value = { progress: 0, label: '', done: false, error: String(e) };
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // keep label layout clear of the floating panels
  useEffect(() => effect(() => {
    insets.value = { left: st.panelOpen.value.layers ? 316 : 16, right: st.focusNode.value || st.quiz.value || st.quizSummary.value ? 376 : 16, top: 70, bottom: 90 };
    viewer?.setInsets(insets.value);
  }), []);

  return (
    <div class={'app' + (st.tool.value === 'dissect' ? ' tool-dissect' : '')}>
      <div class="viewport" ref={vp} />
      <TopBar />
      <LayersPanel />
      <Inspector />
      <Toolbar />
      <QuizPanel />
      <Compass />
      <Tooltip />
      <ContextMenu />
      <SearchPalette />
      <Help />
      <Toast />
      <Loader />
    </div>
  );
}

import { signal } from '@preact/signals';
const backgroundDone = signal(false);

function prettySystem(k: string) {
  return ({ skeletal: 'skeleton', muscular: 'muscles', joints: 'ligaments', regions: 'skin', cardiovascular: 'heart & vessels', nervous: 'nervous system', visceral: 'organs', lymphoid: 'lymphatics', insertions: 'muscle attachments' } as Record<string, string>)[k] ?? k;
}

function TopBar() {
  const a = st.atlas.value;
  const ls = st.loadState.value;
  return (
    <header class="topbar">
      <div class="tb-left">
        <button class={'icon-btn' + (st.panelOpen.value.layers ? ' on' : '')} title="Layers panel" onClick={() => (st.panelOpen.value = { ...st.panelOpen.value, layers: !st.panelOpen.value.layers })}>
          <Icon name="sidebarLeft" size={18} />
        </button>
        <div class="brand"><Logo />AnatomyLab</div>
        {!backgroundDone.value && ls.done && <span class="bg-load"><i style={{ width: `${Math.round(ls.progress * 100)}%` }} />Loading {ls.label}</span>}
      </div>
      <button class="search-btn" onClick={() => (st.searchOpen.value = true)}>
        <Icon name="search" size={16} />
        <span>Search {a ? a.byName.size.toLocaleString() : ''} structures</span>
        <span class="kbd">⌘K</span>
      </button>
      <div class="tb-right">
        <button class={'pill-btn' + (st.quiz.value ? ' on' : '')} onClick={() => (st.quiz.value ? quizStop() : quizStart('identify'))} title="Quiz yourself on what is visible">
          <Icon name="cap" size={17} />Quiz
        </button>
        <button class="icon-btn" title="Help & shortcuts (?)" onClick={() => (st.helpOpen.value = true)}><Icon name="help" size={18} /></button>
      </div>
    </header>
  );
}
