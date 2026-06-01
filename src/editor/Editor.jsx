/* Editor.jsx — root: layout, top bar, and global keyboard shortcuts. */
import { useEffect, useRef } from 'react';
import { EditorStore, StoreContext, useStore, useEditorState } from './store.js';
import { unionAABB } from './geometry.js';
import { exportJSON, exportSVG, exportPNG } from './exporters.js';
import Toolbar from './Toolbar.jsx';
import Canvas from './Canvas.jsx';
import LayersPanel from './LayersPanel.jsx';
import PropertiesPanel from './PropertiesPanel.jsx';

const TOOL_KEYS = { v: 'select', f: 'frame', r: 'rect', o: 'ellipse', l: 'line', t: 'text', h: 'hand' };

export default function Editor() {
  const storeRef = useRef(null);
  if (!storeRef.current) storeRef.current = new EditorStore();
  return (
    <StoreContext.Provider value={storeRef.current}>
      <Shell />
    </StoreContext.Provider>
  );
}

function Shell() {
  const store = useStore();
  useShortcuts(store);
  return (
    <div className="ed-root">
      <TopBar />
      <div className="ed-body">
        <Toolbar />
        <LayersPanel />
        <Canvas />
        <PropertiesPanel />
      </div>
    </div>
  );
}

function zoomAround(store, factor) {
  const svg = document.querySelector('.ed-canvas');
  const cam = store.getState().camera;
  const cx = svg ? svg.clientWidth / 2 : 400;
  const cy = svg ? svg.clientHeight / 2 : 300;
  const zoom = Math.max(0.02, Math.min(256, cam.zoom * factor));
  const wx = cx / cam.zoom + cam.x;
  const wy = cy / cam.zoom + cam.y;
  store.setCamera({ zoom, x: wx - cx / zoom, y: wy - cy / zoom });
}

function zoomToFit(store) {
  const st = store.getState();
  const list = st.order.map((id) => st.nodes[id]).filter((n) => n && !n.hidden);
  const svg = document.querySelector('.ed-canvas');
  if (!list.length || !svg) return store.setCamera({ x: -20, y: -20, zoom: 1 });
  const b = unionAABB(list);
  const pad = 60;
  const zoom = Math.max(0.02, Math.min(4, Math.min(svg.clientWidth / (b.maxX - b.minX + pad * 2), svg.clientHeight / (b.maxY - b.minY + pad * 2))));
  const cw = b.maxX - b.minX;
  const ch = b.maxY - b.minY;
  store.setCamera({ zoom, x: b.minX - (svg.clientWidth / zoom - cw) / 2, y: b.minY - (svg.clientHeight / zoom - ch) / 2 });
}

function useShortcuts(store) {
  useEffect(() => {
    const isField = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const onKey = (e) => {
      if (isField(e.target)) return;
      const meta = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (meta) {
        if (k === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
        if (k === 'y') { e.preventDefault(); store.redo(); return; }
        if (k === 'd') { e.preventDefault(); store.duplicate(); return; }
        if (k === 'c') { e.preventDefault(); store.copy(); return; }
        if (k === 'v') { e.preventDefault(); store.paste(); return; }
        if (k === 'a') { e.preventDefault(); store.selectAll(); return; }
        if (k === ']') { e.preventDefault(); store.reorder(e.shiftKey ? 'front' : 'forward'); return; }
        if (k === '[') { e.preventDefault(); store.reorder(e.shiftKey ? 'back' : 'backward'); return; }
        if (k === '0') { e.preventDefault(); store.setCamera({ ...store.getState().camera, zoom: 1 }); return; }
        if (k === '=' || k === '+') { e.preventDefault(); zoomAround(store, 1.2); return; }
        if (k === '-') { e.preventDefault(); zoomAround(store, 1 / 1.2); return; }
        return;
      }

      if (k === 'delete' || k === 'backspace') { e.preventDefault(); store.deleteSelection(); return; }
      if (k === 'escape') { store.select([]); store.setTool('select'); store.setEditing(null); return; }
      if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright') {
        if (!store.getState().selection.length) return;
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = (k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0);
        const dy = (k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
        store.pushHistory('nudge');
        const map = {};
        for (const id of store.getState().selection) { const n = store.getState().nodes[id]; map[id] = { x: n.x + dx, y: n.y + dy }; }
        store.updateNodes(map);
        return;
      }
      if (k === '1' && e.shiftKey) { e.preventDefault(); zoomToFit(store); return; }
      if (TOOL_KEYS[k] && !e.shiftKey) { store.setTool(TOOL_KEYS[k]); }
    };
    const onKeyUp = (e) => { if (!(e.metaKey || e.ctrlKey)) store.endCoalesce(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); };
  }, [store]);
}

function TopBar() {
  const store = useStore();
  const state = useEditorState();
  const fileRef = useRef(null);

  const onImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { store.loadDocument(JSON.parse(reader.result)); }
      catch (err) { alert('Could not load file: ' + err.message); }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="ed-topbar">
      <div className="ed-brand"><span className="ed-logo">◆</span> Design Editor</div>
      <div className="ed-topgroup">
        <button className="ed-tbtn" onClick={() => { if (confirm('Clear the canvas?')) store.clear(); }}>New</button>
        <button className="ed-tbtn" onClick={() => fileRef.current.click()}>Import</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
        <div className="ed-divider" />
        <button className="ed-tbtn" onClick={() => exportSVG(state)}>SVG</button>
        <button className="ed-tbtn" onClick={() => exportPNG(state).catch((err) => alert('PNG export failed: ' + err.message))}>PNG</button>
        <button className="ed-tbtn" onClick={() => exportJSON(state)}>JSON</button>
      </div>
      <div className="ed-topgroup">
        <button className="ed-tbtn" title="Undo (Ctrl+Z)" onClick={() => store.undo()}>↶</button>
        <button className="ed-tbtn" title="Redo (Ctrl+Shift+Z)" onClick={() => store.redo()}>↷</button>
        <div className="ed-divider" />
        <button className="ed-tbtn" onClick={() => zoomAround(store, 1 / 1.2)}>−</button>
        <button className="ed-tbtn ed-zoom" onClick={() => store.setCamera({ ...state.camera, zoom: 1 })}>{Math.round(state.camera.zoom * 100)}%</button>
        <button className="ed-tbtn" onClick={() => zoomAround(store, 1.2)}>+</button>
        <button className="ed-tbtn" title="Zoom to fit (Shift+1)" onClick={() => zoomToFit(store)}>Fit</button>
      </div>
    </div>
  );
}
