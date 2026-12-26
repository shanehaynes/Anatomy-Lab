import { useState } from 'preact/hooks';
import * as st from '../store';
import { cmd, sectionLevel, viewer } from '../controller';
import { Icon } from './icons';

type Pop = null | 'views' | 'section' | 'explode';

export function Toolbar() {
  const [pop, setPop] = useState<Pop>(null);
  const sec = st.section.value;
  const toggle = (p: Pop) => setPop(pop === p ? null : p);
  const dissect = st.tool.value === 'dissect';
  return (
    <div class="toolbar-wrap">
      {pop === 'views' && (
        <div class="popover views">
          {(['anterior', 'posterior', 'right', 'left', 'superior', 'inferior'] as const).map((v) => (
            <button key={v} onClick={() => { viewer.view(v); setPop(null); }}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      )}
      {pop === 'section' && (
        <div class="popover section">
          <div class="seg small">
            {([['axial', 'Axial'], ['sagittal', 'Sagittal'], ['coronal', 'Coronal']] as const).map(([k, l]) => (
              <button key={k} class={sec.axis === k ? 'on' : ''} onClick={() => (st.section.value = { ...sec, axis: k })}>{l}</button>
            ))}
          </div>
          <div class="slider-row">
            <input type="range" min={0} max={1} step={0.001} value={sec.pos} disabled={sec.axis === 'none'}
              onInput={(e) => (st.section.value = { ...sec, pos: Number((e.target as HTMLInputElement).value), axis: sec.axis === 'none' ? 'axial' : sec.axis })} />
            <button class="icon-btn" title="Flip side kept" onClick={() => (st.section.value = { ...sec, flip: !sec.flip })}><Icon name="flip" size={16} /></button>
          </div>
          <div class="pop-foot">
            <span class="fine">{sec.axis === 'none' ? 'Pick a plane' : sec.axis === 'coronal' ? 'Frontal (coronal) plane' : <b class="level">{sectionLevel(sec.axis, sec.pos)}</b>}</span>
            {sec.axis !== 'none' && <button class="link" title="Square-on, oriented like a CT or MRI slice" onClick={() => {
              if (sec.flip) st.section.value = { ...sec, flip: false };
              requestAnimationFrame(() => viewer.viewCut(true));
            }}>View as CT / MRI</button>}
            {sec.axis !== 'none' && <button class="link" onClick={() => (st.section.value = { ...sec, axis: 'none' })}>Remove</button>}
          </div>
        </div>
      )}
      {pop === 'explode' && (
        <div class="popover explode">
          <div class="slider-row">
            <span>Explode</span>
            <input type="range" min={0} max={1} step={0.005} value={st.explode.value} onInput={(e) => (st.explode.value = Number((e.target as HTMLInputElement).value))} />
          </div>
          <p class="fine">{st.selection.value.length > 1 ? 'Separates the selected structures.' : 'Separates all visible structures. Select several to explode just those.'}</p>
        </div>
      )}
      <div class="toolbar" role="toolbar">
        <div class="seg tool">
          <button class={!dissect ? 'on' : ''} onClick={() => (st.tool.value = 'select')} title="Select (Esc)"><Icon name="pointer" size={17} /></button>
          <button class={dissect ? 'on dissect' : ''} onClick={() => (st.tool.value = 'dissect')} title="Dissect: click to remove (D)"><Icon name="scalpel" size={17} /></button>
        </div>
        <span class="sep" />
        <Btn icon="home" title="Reset view (0)" run={() => viewer.home()} />
        <Btn icon="cube" title="Standard views" on={pop === 'views'} run={() => toggle('views')} />
        <span class="sep" />
        <Btn icon="slice" title="Cross-section (X)" on={pop === 'section' || sec.axis !== 'none'} run={() => { const opening = pop !== 'section'; toggle('section'); if (opening && sec.axis === 'none') st.section.value = { ...sec, axis: 'axial' }; }} />
        <Btn icon="explode" title="Explode" on={pop === 'explode' || st.explode.value > 0} run={() => toggle('explode')} />
        <Btn icon="tag" title="Labels (L)" on={st.labelsOn.value} run={() => (st.labelsOn.value = !st.labelsOn.value)} />
        <span class="sep" />
        <Btn icon="undo" title="Undo (⌘Z)" disabled={!st.historySize.value.undo} run={st.undo} />
        <Btn icon="redo" title="Redo (⇧⌘Z)" disabled={!st.historySize.value.redo} run={st.redo} />
        <Btn icon="reset" title="Reset dissection" run={() => cmd.resetAll()} />
      </div>
      {(st.hiddenCount.value > 0 || st.isolated.value) && (
        <div class="status-chip">
          {st.isolated.value ? <span>Isolating {st.isolated.value.size}</span> : <span>{st.hiddenCount.value} removed</span>}
          <button class="link" onClick={() => st.showAll()}>Restore all</button>
        </div>
      )}
    </div>
  );
}

function Btn({ icon, title, run, on, disabled }: { icon: string; title: string; run: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <button class={'tb' + (on ? ' on' : '')} onClick={run} title={title} aria-label={title} disabled={disabled}>
      <Icon name={icon} size={18} />
    </button>
  );
}
