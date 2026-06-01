/* ==========================================================================
   store.js — tiny external store for the editor (no deps).
   State is replaced immutably on every change so useSyncExternalStore works.
   History (undo/redo) snapshots only the document: { nodes, order, selection }.
   Camera, tool and the inline text-editing flag are intentionally NOT undoable.
   ========================================================================== */

import { createContext, useContext, useSyncExternalStore } from 'react';
import { nodeAABB, unionAABB } from './geometry.js';

const STORAGE_KEY = 'sharapov.editor:doc:v1';

let _seq = 0;
export const uid = (p = 'n') =>
  `${p}_${Date.now().toString(36)}${(_seq++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export const DEFAULTS = {
  rect: { fill: '#a8b3ff', stroke: '#000000', strokeWidth: 0, hasStroke: false, hasFill: true, radius: 0, opacity: 1 },
  ellipse: { fill: '#ffd089', stroke: '#000000', strokeWidth: 0, hasStroke: false, hasFill: true, radius: 0, opacity: 1 },
  frame: { fill: '#ffffff', stroke: '#c8c8c8', strokeWidth: 1, hasStroke: true, hasFill: true, radius: 0, opacity: 1 },
  line: { fill: '#000000', stroke: '#222222', strokeWidth: 2, hasStroke: true, hasFill: false, radius: 0, opacity: 1 },
  text: {
    fill: '#000000', stroke: '#000000', strokeWidth: 0, hasStroke: false, hasFill: true, radius: 0, opacity: 1,
    text: 'Text', fontSize: 24, fontWeight: 500, align: 'left', color: '#14110c',
  },
};

let _typeCount = {};
function defaultName(type) {
  _typeCount[type] = (_typeCount[type] || 0) + 1;
  const label = type[0].toUpperCase() + type.slice(1);
  return `${label} ${_typeCount[type]}`;
}

export function makeNode(type, box) {
  return {
    id: uid(type),
    type,
    name: defaultName(type),
    x: box.x, y: box.y, w: box.w, h: box.h,
    rotation: 0,
    hidden: false,
    locked: false,
    ...structuredClone(DEFAULTS[type] || DEFAULTS.rect),
  };
}

function seedDoc() {
  const a = makeNode('frame', { x: 60, y: 60, w: 420, h: 280 });
  a.name = 'Frame 1';
  const b = makeNode('rect', { x: 110, y: 120, w: 160, h: 110 });
  b.radius = 16;
  b.fill = '#a8b3ff';
  const c = makeNode('ellipse', { x: 300, y: 150, w: 120, h: 120 });
  const t = makeNode('text', { x: 110, y: 250, w: 300, h: 40 });
  t.text = 'Double-click to edit · drag to move';
  t.fontSize = 18;
  t.color = '#4d4940';
  _typeCount = {};
  return { nodes: keyBy([a, b, c, t]), order: [a.id, b.id, c.id, t.id], selection: [] };
}

const keyBy = (arr) => arr.reduce((m, n) => ((m[n.id] = n), m), {});

function loadDoc() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.nodes && Array.isArray(d.order)) return { nodes: d.nodes, order: d.order, selection: [] };
    }
  } catch { /* ignore corrupt storage */ }
  return seedDoc();
}

const snapshot = (s) => ({ nodes: structuredClone(s.nodes), order: [...s.order], selection: [...s.selection] });

export class EditorStore {
  constructor() {
    const doc = loadDoc();
    this.state = { ...doc, tool: 'select', camera: { x: -20, y: -20, zoom: 1 }, editingId: null };
    this.listeners = new Set();
    this.past = [];
    this.future = [];
    this._tag = null;
    this.clipboard = null;
    this._saveTimer = null;
  }

  // ---- subscription -------------------------------------------------------
  subscribe = (fn) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  _set(patch, persist = false) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
    if (persist) this._scheduleSave();
  }

  _scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      try {
        const { nodes, order } = this.state;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ nodes, order }));
      } catch { /* quota / private mode */ }
    }, 250);
  }

  // ---- selectors ----------------------------------------------------------
  selectedNodes() {
    return this.state.selection.map((id) => this.state.nodes[id]).filter(Boolean);
  }

  // ---- history ------------------------------------------------------------
  pushHistory(tag = null) {
    if (tag && tag === this._tag) return; // coalesce a burst of same-kind edits
    this.past.push(snapshot(this.state));
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this._tag = tag;
  }
  endCoalesce() {
    this._tag = null;
  }
  undo() {
    if (!this.past.length) return;
    this.future.push(snapshot(this.state));
    const s = this.past.pop();
    this._tag = null;
    this._set({ nodes: s.nodes, order: s.order, selection: s.selection }, true);
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(snapshot(this.state));
    const s = this.future.pop();
    this._tag = null;
    this._set({ nodes: s.nodes, order: s.order, selection: s.selection }, true);
  }

  // ---- view ---------------------------------------------------------------
  setTool(tool) {
    this._set({ tool, editingId: null });
  }
  setCamera(camera) {
    this._set({ camera });
  }
  setEditing(id) {
    this._set({ editingId: id });
  }

  // ---- selection ----------------------------------------------------------
  select(ids) {
    this._set({ selection: Array.isArray(ids) ? ids : [ids] });
  }
  toggleInSelection(id) {
    const has = this.state.selection.includes(id);
    this._set({ selection: has ? this.state.selection.filter((x) => x !== id) : [...this.state.selection, id] });
  }
  selectAll() {
    this._set({ selection: this.state.order.filter((id) => !this.state.nodes[id].locked) });
  }

  // ---- mutations (caller decides when to pushHistory) ---------------------
  addNode(node) {
    this._set(
      { nodes: { ...this.state.nodes, [node.id]: node }, order: [...this.state.order, node.id], selection: [node.id] },
      true
    );
  }
  updateNodes(map) {
    const nodes = { ...this.state.nodes };
    for (const id in map) if (nodes[id]) nodes[id] = { ...nodes[id], ...map[id] };
    this._set({ nodes }, true);
  }
  patchSelection(partial) {
    const map = {};
    for (const id of this.state.selection) map[id] = partial;
    this.updateNodes(map);
  }
  deleteNodes(ids) {
    const set = new Set(ids);
    const nodes = { ...this.state.nodes };
    ids.forEach((id) => delete nodes[id]);
    this._set(
      {
        nodes,
        order: this.state.order.filter((id) => !set.has(id)),
        selection: this.state.selection.filter((id) => !set.has(id)),
      },
      true
    );
  }
  deleteSelection() {
    if (!this.state.selection.length) return;
    this.pushHistory();
    this.deleteNodes(this.state.selection);
  }

  duplicate(ids = this.state.selection, dx = 16, dy = 16) {
    if (!ids.length) return;
    this.pushHistory();
    const nodes = { ...this.state.nodes };
    const order = [...this.state.order];
    const fresh = [];
    for (const id of ids) {
      const src = this.state.nodes[id];
      if (!src) continue;
      const copy = { ...structuredClone(src), id: uid(src.type), x: src.x + dx, y: src.y + dy, name: src.name + ' copy' };
      nodes[copy.id] = copy;
      order.push(copy.id);
      fresh.push(copy.id);
    }
    this._set({ nodes, order, selection: fresh }, true);
  }

  copy() {
    this.clipboard = this.selectedNodes().map((n) => structuredClone(n));
  }
  paste() {
    if (!this.clipboard || !this.clipboard.length) return;
    this.pushHistory();
    const nodes = { ...this.state.nodes };
    const order = [...this.state.order];
    const fresh = [];
    for (const src of this.clipboard) {
      const copy = { ...structuredClone(src), id: uid(src.type), x: src.x + 24, y: src.y + 24 };
      nodes[copy.id] = copy;
      order.push(copy.id);
      fresh.push(copy.id);
    }
    this._set({ nodes, order, selection: fresh }, true);
  }

  // ---- z-order ------------------------------------------------------------
  reorder(kind) {
    const sel = this.state.selection;
    if (!sel.length) return;
    this.pushHistory();
    const set = new Set(sel);
    const rest = this.state.order.filter((id) => !set.has(id));
    const picked = this.state.order.filter((id) => set.has(id));
    let order;
    if (kind === 'front') order = [...rest, ...picked];
    else if (kind === 'back') order = [...picked, ...rest];
    else {
      // forward / backward: shift each selected one slot, respecting boundaries
      order = [...this.state.order];
      const idxs = picked.map((id) => order.indexOf(id));
      if (kind === 'forward') {
        for (let i = idxs.length - 1; i >= 0; i--) {
          const j = idxs[i];
          if (j < order.length - 1 && !set.has(order[j + 1])) [order[j], order[j + 1]] = [order[j + 1], order[j]];
        }
      } else {
        for (let i = 0; i < idxs.length; i++) {
          const j = idxs[i];
          if (j > 0 && !set.has(order[j - 1])) [order[j], order[j - 1]] = [order[j - 1], order[j]];
        }
      }
    }
    this._set({ order }, true);
  }

  moveInOrder(id, beforeId) {
    // drag-reorder in the layers panel; beforeId === null means move to top.
    this.pushHistory();
    const order = this.state.order.filter((x) => x !== id);
    if (beforeId == null) order.push(id);
    else {
      const idx = order.indexOf(beforeId);
      order.splice(idx < 0 ? order.length : idx, 0, id);
    }
    this._set({ order }, true);
  }

  // ---- alignment ----------------------------------------------------------
  align(kind) {
    const sel = this.selectedNodes();
    if (sel.length < 2) return;
    this.pushHistory();
    const bounds = sel.map((n) => ({ n, b: nodeAABB(n) }));
    const all = unionAABB(sel);
    const map = {};
    for (const { n, b } of bounds) {
      let dx = 0;
      let dy = 0;
      if (kind === 'left') dx = all.minX - b.minX;
      else if (kind === 'right') dx = all.maxX - b.maxX;
      else if (kind === 'hcenter') dx = (all.minX + all.maxX) / 2 - (b.minX + b.maxX) / 2;
      else if (kind === 'top') dy = all.minY - b.minY;
      else if (kind === 'bottom') dy = all.maxY - b.maxY;
      else if (kind === 'vcenter') dy = (all.minY + all.maxY) / 2 - (b.minY + b.maxY) / 2;
      map[n.id] = { x: n.x + dx, y: n.y + dy };
    }
    this.updateNodes(map);
  }

  // ---- document ops -------------------------------------------------------
  clear() {
    this.pushHistory();
    this._set({ nodes: {}, order: [], selection: [] }, true);
  }
  loadDocument(doc) {
    if (!doc || !doc.nodes || !Array.isArray(doc.order)) throw new Error('Invalid document');
    this.pushHistory();
    this._set({ nodes: doc.nodes, order: doc.order, selection: [] }, true);
  }
}

export const StoreContext = createContext(null);
export const useStore = () => useContext(StoreContext);
export const useEditorState = () => {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getState);
};
