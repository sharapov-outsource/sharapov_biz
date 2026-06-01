/* PropertiesPanel — right panel: geometry, appearance, text, arrange, align. */
import { useStore, useEditorState } from './store.js';
import { nodeAABB } from './geometry.js';

function Num({ label, value, onCommit, step = 1, min }) {
  return (
    <label className="ed-field">
      <span className="ed-field-label">{label}</span>
      <input
        type="number"
        className="ed-input"
        value={Math.round((value + Number.EPSILON) * 100) / 100}
        step={step}
        min={min}
        onChange={(e) => onCommit(parseFloat(e.target.value))}
      />
    </label>
  );
}

function Color({ value, onCommit }) {
  return (
    <span className="ed-color">
      <input type="color" value={value} onChange={(e) => onCommit(e.target.value)} />
      <input className="ed-input ed-hex" value={value} onChange={(e) => onCommit(e.target.value)} />
    </span>
  );
}

export default function PropertiesPanel() {
  const store = useStore();
  const { selection, nodes, camera, order } = useEditorState();
  const sel = selection.map((id) => nodes[id]).filter(Boolean);

  const set = (partial, tag) => { store.pushHistory(tag); store.patchSelection(partial); };
  const setOne = (id, partial, tag) => { store.pushHistory(tag); store.updateNodes({ [id]: partial }); };

  if (sel.length === 0) {
    return (
      <div className="ed-panel ed-props">
        <div className="ed-panel-head">Design</div>
        <div className="ed-section">
          <div className="ed-row"><span className="ed-muted">Zoom</span><span>{Math.round(camera.zoom * 100)}%</span></div>
          <div className="ed-row"><span className="ed-muted">Layers</span><span>{order.length}</span></div>
          <p className="ed-hint">Pick a tool on the left, then drag on the canvas. Select a layer to edit its properties.</p>
        </div>
      </div>
    );
  }

  const multi = sel.length > 1;
  const n = sel[0];

  return (
    <div className="ed-panel ed-props">
      <div className="ed-panel-head">{multi ? `${sel.length} selected` : n.name}</div>

      {/* Arrange */}
      <div className="ed-section">
        <div className="ed-section-title">Arrange</div>
        <div className="ed-btn-row">
          <button className="ed-mini" title="Bring to front" onClick={() => store.reorder('front')}>⤒</button>
          <button className="ed-mini" title="Forward" onClick={() => store.reorder('forward')}>↑</button>
          <button className="ed-mini" title="Backward" onClick={() => store.reorder('backward')}>↓</button>
          <button className="ed-mini" title="Send to back" onClick={() => store.reorder('back')}>⤓</button>
        </div>
        {multi && (
          <div className="ed-btn-row">
            <button className="ed-mini" title="Align left" onClick={() => store.align('left')}>⇤</button>
            <button className="ed-mini" title="Align center" onClick={() => store.align('hcenter')}>⇔</button>
            <button className="ed-mini" title="Align right" onClick={() => store.align('right')}>⇥</button>
            <button className="ed-mini" title="Align top" onClick={() => store.align('top')}>⤒</button>
            <button className="ed-mini" title="Align middle" onClick={() => store.align('vcenter')}>⇕</button>
            <button className="ed-mini" title="Align bottom" onClick={() => store.align('bottom')}>⤓</button>
          </div>
        )}
      </div>

      {/* Geometry — single only (group resize is intentionally out of scope) */}
      {!multi && (
        <div className="ed-section">
          <div className="ed-section-title">Position &amp; size</div>
          <div className="ed-grid2">
            <Num label="X" value={n.x} onCommit={(v) => setOne(n.id, { x: v }, 'geom')} />
            <Num label="Y" value={n.y} onCommit={(v) => setOne(n.id, { y: v }, 'geom')} />
            <Num label="W" value={n.w} min={1} onCommit={(v) => setOne(n.id, { w: Math.max(1, v) }, 'geom')} />
            <Num label="H" value={n.h} min={1} onCommit={(v) => setOne(n.id, { h: Math.max(1, v) }, 'geom')} />
            <Num label="∠" value={n.rotation || 0} onCommit={(v) => setOne(n.id, { rotation: v }, 'geom')} />
            {(n.type === 'rect' || n.type === 'frame') && (
              <Num label="⌜" value={n.radius || 0} min={0} onCommit={(v) => setOne(n.id, { radius: Math.max(0, v) }, 'geom')} />
            )}
          </div>
        </div>
      )}

      {/* Appearance */}
      <div className="ed-section">
        <div className="ed-section-title">Appearance</div>
        <div className="ed-field">
          <span className="ed-field-label">Opacity</span>
          <input type="range" min="0" max="1" step="0.01" value={n.opacity}
            onChange={(e) => set({ opacity: parseFloat(e.target.value) }, 'opacity')} />
          <span className="ed-pct">{Math.round(n.opacity * 100)}%</span>
        </div>
      </div>

      {/* Fill */}
      {n.type !== 'line' && (
        <div className="ed-section">
          <div className="ed-section-title">
            <label className="ed-check">
              <input type="checkbox" checked={n.hasFill} onChange={(e) => set({ hasFill: e.target.checked }, 'fill')} />
              {n.type === 'text' ? 'Text color' : 'Fill'}
            </label>
          </div>
          {n.hasFill && (n.type === 'text'
            ? <Color value={n.color} onCommit={(v) => set({ color: v }, 'fill')} />
            : <Color value={n.fill} onCommit={(v) => set({ fill: v }, 'fill')} />)}
        </div>
      )}

      {/* Stroke */}
      <div className="ed-section">
        <div className="ed-section-title">
          <label className="ed-check">
            <input type="checkbox" checked={n.hasStroke} onChange={(e) => set({ hasStroke: e.target.checked }, 'stroke')} />
            {n.type === 'line' ? 'Line' : 'Stroke'}
          </label>
        </div>
        {(n.hasStroke || n.type === 'line') && (
          <>
            <Color value={n.stroke} onCommit={(v) => set({ stroke: v }, 'stroke')} />
            <Num label="Width" value={n.strokeWidth} min={0} step={0.5} onCommit={(v) => set({ strokeWidth: Math.max(0, v) }, 'stroke')} />
          </>
        )}
      </div>

      {/* Text */}
      {!multi && n.type === 'text' && (
        <div className="ed-section">
          <div className="ed-section-title">Text</div>
          <textarea className="ed-input ed-textarea" value={n.text}
            onChange={(e) => setOne(n.id, { text: e.target.value }, 'text-prop')} />
          <div className="ed-grid2">
            <Num label="Size" value={n.fontSize} min={1} onCommit={(v) => setOne(n.id, { fontSize: Math.max(1, v) }, 'text-prop')} />
            <label className="ed-field">
              <span className="ed-field-label">Weight</span>
              <select className="ed-input" value={n.fontWeight} onChange={(e) => setOne(n.id, { fontWeight: parseInt(e.target.value) }, 'text-prop')}>
                {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
          </div>
          <div className="ed-btn-row">
            {['left', 'center', 'right'].map((a) => (
              <button key={a} className={'ed-mini' + (n.align === a ? ' is-active' : '')} onClick={() => setOne(n.id, { align: a }, 'text-prop')}>
                {a === 'left' ? '⬅' : a === 'center' ? '⬌' : '➡'}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ed-section">
        <button className="ed-danger" onClick={() => store.deleteSelection()}>Delete {multi ? `(${sel.length})` : ''}</button>
      </div>
    </div>
  );
}
