/* ==========================================================================
   Canvas.jsx — the interactive drawing surface.
   Renders the scene in an <svg> with a single pan/zoom transform, plus a
   screen-space overlay for selection handles, marquee and inline text editing.
   ========================================================================== */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, useEditorState, makeNode } from './store.js';
import {
  clamp, rotate, toDeg, nodeCenter, nodeCorners, nodeAABB, unionAABB,
  pointInNode, worldToScreen, screenToWorld, rectsIntersect, handlePositions,
  resizeNode, HANDLE_FRAC,
} from './geometry.js';

const SHAPE_TOOLS = new Set(['rect', 'ellipse', 'line', 'frame', 'text']);
const HANDLE_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const MIN_DRAG = 3; // screen px before a click becomes a drag

export default function Canvas() {
  const store = useStore();
  const state = useEditorState();
  const { nodes, order, selection, tool, camera, editingId } = state;

  const svgRef = useRef(null);
  const gesture = useRef(null); // active interaction descriptor
  const spaceDown = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [marquee, setMarquee] = useState(null); // screen-space rect
  const [hoverId, setHoverId] = useState(null);

  // Track container size for the full-bleed svg + grid.
  useLayoutEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Space = temporary pan. Tracked here so it composes with any active tool.
  useEffect(() => {
    const isField = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const down = (e) => { if (e.code === 'Space' && !isField(e.target)) { spaceDown.current = true; e.preventDefault(); } };
    const up = (e) => { if (e.code === 'Space') spaceDown.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // Wheel: ctrl/meta -> zoom to cursor, otherwise pan. Needs a non-passive listener.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e) => {
      e.preventDefault();
      const cam = store.getState().camera;
      const rect = svg.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.01);
        const zoom = clamp(cam.zoom * factor, 0.02, 256);
        const wx = sx / cam.zoom + cam.x;
        const wy = sy / cam.zoom + cam.y;
        store.setCamera({ zoom, x: wx - sx / zoom, y: wy - sy / zoom });
      } else {
        store.setCamera({ ...cam, x: cam.x + e.deltaX / cam.zoom, y: cam.y + e.deltaY / cam.zoom });
      }
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [store]);

  // ---- coordinate helpers -------------------------------------------------
  const pointer = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    return { screen, world: screenToWorld(screen, store.getState().camera) };
  };

  // ---- gesture starts -----------------------------------------------------
  const beginPan = (e) => {
    const cam = store.getState().camera;
    gesture.current = { mode: 'pan', sx: e.clientX, sy: e.clientY, camX: cam.x, camY: cam.y };
    svgRef.current.setPointerCapture(e.pointerId);
  };

  const onBackgroundDown = (e) => {
    if (e.button === 1 || spaceDown.current || tool === 'hand') return beginPan(e);
    if (e.button !== 0) return;
    const { screen, world } = pointer(e);
    svgRef.current.setPointerCapture(e.pointerId);

    if (SHAPE_TOOLS.has(tool)) {
      store.pushHistory();
      const node = makeNode(tool, { x: world.x, y: world.y, w: 0, h: 0 });
      store.addNode(node);
      gesture.current = { mode: 'draw', id: node.id, ox: world.x, oy: world.y, moved: false };
      return;
    }
    // select tool on empty space -> marquee
    if (!e.shiftKey) store.select([]);
    gesture.current = { mode: 'marquee', sx: screen.x, sy: screen.y, additive: e.shiftKey, base: state.selection };
    setMarquee({ x: screen.x, y: screen.y, w: 0, h: 0 });
  };

  const onNodeDown = (e, id) => {
    if (tool !== 'select' || spaceDown.current) return; // let background tool/pan run
    const node = store.getState().nodes[id];
    if (!node || node.locked) return;
    e.stopPropagation();
    svgRef.current.setPointerCapture(e.pointerId);
    const { world } = pointer(e);

    let sel = store.getState().selection;
    let clickId = null;
    if (e.shiftKey) {
      store.toggleInSelection(id);
      sel = store.getState().selection;
    } else if (!sel.includes(id)) {
      store.select([id]);
      sel = [id];
    } else {
      clickId = id; // maybe collapse to just this on click-without-drag
    }
    store.pushHistory('move');
    const starts = {};
    for (const sid of sel) { const n = store.getState().nodes[sid]; if (n) starts[sid] = { x: n.x, y: n.y }; }
    gesture.current = { mode: 'drag', ox: world.x, oy: world.y, starts, clickId, moved: false };
  };

  const onHandleDown = (e, handle) => {
    e.stopPropagation();
    svgRef.current.setPointerCapture(e.pointerId);
    const node = store.selectedNodes()[0];
    store.pushHistory('resize');
    gesture.current = { mode: 'resize', handle, id: node.id, start: { ...node } };
  };

  const onRotateDown = (e) => {
    e.stopPropagation();
    svgRef.current.setPointerCapture(e.pointerId);
    const node = store.selectedNodes()[0];
    const c = nodeCenter(node);
    const { world } = pointer(e);
    store.pushHistory('rotate');
    gesture.current = {
      mode: 'rotate', id: node.id, cx: c.x, cy: c.y,
      startAngle: toDeg(Math.atan2(world.y - c.y, world.x - c.x)),
      startRot: node.rotation || 0,
    };
  };

  // ---- gesture move / up --------------------------------------------------
  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g) {
      if (tool === 'select') updateHover(e);
      return;
    }
    const { screen, world } = pointer(e);

    if (g.mode === 'pan') {
      const cam = store.getState().camera;
      store.setCamera({ ...cam, x: g.camX - (e.clientX - g.sx) / cam.zoom, y: g.camY - (e.clientY - g.sy) / cam.zoom });
      return;
    }
    if (g.mode === 'draw') {
      let w = world.x - g.ox;
      let h = world.y - g.oy;
      if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
      store.updateNodes({ [g.id]: { x: Math.min(g.ox, g.ox + w), y: Math.min(g.oy, g.oy + h), w: Math.abs(w), h: Math.abs(h) } });
      g.moved = true;
      return;
    }
    if (g.mode === 'drag') {
      let dx = world.x - g.ox;
      let dy = world.y - g.oy;
      const cam = store.getState().camera;
      if (Math.hypot(dx, dy) * cam.zoom > MIN_DRAG) g.moved = true;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const map = {};
      for (const id in g.starts) map[id] = { x: g.starts[id].x + dx, y: g.starts[id].y + dy };
      store.updateNodes(map);
      return;
    }
    if (g.mode === 'resize') {
      store.updateNodes({ [g.id]: resizeNode(g.start, g.handle, world, e.shiftKey) });
      return;
    }
    if (g.mode === 'rotate') {
      let rot = g.startRot + (toDeg(Math.atan2(world.y - g.cy, world.x - g.cx)) - g.startAngle);
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      rot = ((rot % 360) + 360) % 360;
      store.updateNodes({ [g.id]: { rotation: rot } });
      return;
    }
    if (g.mode === 'marquee') {
      const r = { x: Math.min(g.sx, screen.x), y: Math.min(g.sy, screen.y), w: Math.abs(screen.x - g.sx), h: Math.abs(screen.y - g.sy) };
      setMarquee(r);
      return;
    }
  };

  const onPointerUp = (e) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    try { svgRef.current.releasePointerCapture(e.pointerId); } catch { /* not captured */ }

    if (g.mode === 'draw') {
      const n = store.getState().nodes[g.id];
      if (!g.moved || n.w < MIN_DRAG || n.h < MIN_DRAG) {
        // a click (not a drag): give the shape a sensible default size
        const def = g.id.startsWith('text') ? { w: 220, h: 36 } : g.id.startsWith('line') ? { w: 160, h: 0 } : { w: 120, h: 120 };
        store.updateNodes({ [g.id]: { x: n.x - def.w / 2, y: n.y - def.h / 2, ...def } });
      }
      if (g.id.startsWith('text')) store.setEditing(g.id);
      store.setTool('select');
      store.endCoalesce();
      return;
    }
    if (g.mode === 'drag') {
      if (!g.moved && g.clickId) store.select([g.clickId]);
      store.endCoalesce();
      return;
    }
    if (g.mode === 'resize' || g.mode === 'rotate') { store.endCoalesce(); return; }
    if (g.mode === 'marquee') {
      const cam = store.getState().camera;
      const tl = screenToWorld({ x: g.sx, y: g.sy }, cam);
      const br = screenToWorld({ x: e.clientX - svgRef.current.getBoundingClientRect().left, y: e.clientY - svgRef.current.getBoundingClientRect().top }, cam);
      const box = { minX: Math.min(tl.x, br.x), minY: Math.min(tl.y, br.y), maxX: Math.max(tl.x, br.x), maxY: Math.max(tl.y, br.y) };
      const hits = store.getState().order.filter((id) => {
        const n = store.getState().nodes[id];
        return n && !n.hidden && !n.locked && rectsIntersect(nodeAABB(n), box);
      });
      store.select(g.additive ? Array.from(new Set([...g.base, ...hits])) : hits);
      setMarquee(null);
      return;
    }
  };

  const updateHover = (e) => {
    const { world } = pointer(e);
    const st = store.getState();
    let found = null;
    for (let i = st.order.length - 1; i >= 0; i--) {
      const n = st.nodes[st.order[i]];
      if (n && !n.hidden && !n.locked && pointInNode(n, world.x, world.y)) { found = n.id; break; }
    }
    setHoverId(found);
  };

  const onDoubleClick = (e) => {
    const { world } = pointer(e);
    const st = store.getState();
    for (let i = st.order.length - 1; i >= 0; i--) {
      const n = st.nodes[st.order[i]];
      if (n && !n.hidden && pointInNode(n, world.x, world.y)) {
        if (n.type === 'text') { store.select([n.id]); store.setEditing(n.id); }
        return;
      }
    }
  };

  // ---- render -------------------------------------------------------------
  const cam = camera;
  const sceneTransform = `translate(${-cam.x * cam.zoom} ${-cam.y * cam.zoom}) scale(${cam.zoom})`;
  const gridStep = 50 * cam.zoom;
  const cursor = spaceDown.current || tool === 'hand' ? 'grab' : SHAPE_TOOLS.has(tool) ? 'crosshair' : 'default';

  const selNodes = selection.map((id) => nodes[id]).filter(Boolean);
  const single = selNodes.length === 1 && !editingId ? selNodes[0] : null;
  const groupBox = selNodes.length > 1 ? unionAABB(selNodes) : null;

  return (
    <div className="ed-canvas-wrap">
      <svg
        ref={svgRef}
        className="ed-canvas"
        style={{ cursor }}
        width={size.w}
        height={size.h}
        onPointerDown={onBackgroundDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHoverId(null)}
        onDoubleClick={onDoubleClick}
      >
        <defs>
          <pattern id="ed-grid" width={gridStep} height={gridStep} patternUnits="userSpaceOnUse"
            patternTransform={`translate(${-cam.x * cam.zoom} ${-cam.y * cam.zoom})`}>
            <circle cx={0.5} cy={0.5} r={Math.min(1.1, 0.9)} fill="rgba(20,17,12,0.16)" />
          </pattern>
        </defs>
        <rect x={0} y={0} width={size.w} height={size.h} fill="url(#ed-grid)" />

        <g transform={sceneTransform}>
          {order.map((id) => {
            const n = nodes[id];
            if (!n || n.hidden) return null;
            return <SceneNode key={id} node={n} onDown={onNodeDown} editing={editingId === id} />;
          })}
        </g>

        {/* screen-space overlay */}
        <g>
          {hoverId && hoverId !== single?.id && !single && selNodes.length === 0 && nodes[hoverId] && (
            <OutlinePoly node={nodes[hoverId]} cam={cam} className="ed-hover" />
          )}
          {groupBox && <GroupBox box={groupBox} cam={cam} />}
          {single && <SelectionFrame node={single} cam={cam} onHandleDown={onHandleDown} onRotateDown={onRotateDown} />}
          {marquee && (
            <rect className="ed-marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} />
          )}
        </g>
      </svg>

      {editingId && nodes[editingId] && (
        <TextEditor node={nodes[editingId]} cam={cam} store={store} />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* A single rendered node. Visible shape (no pointer events) + invisible hit  */
/* shape on top so the whole bbox is clickable even for fill-less shapes.      */
/* -------------------------------------------------------------------------- */
function SceneNode({ node: n, onDown, editing }) {
  const c = nodeCenter(n);
  const transform = n.rotation ? `rotate(${n.rotation} ${c.x} ${c.y})` : undefined;
  const fill = n.hasFill ? n.fill : 'none';
  const stroke = n.hasStroke ? n.stroke : 'none';
  const sw = n.hasStroke ? n.strokeWidth : 0;
  const hit = (
    <rect x={n.x} y={n.y} width={n.w} height={n.h} fill="transparent" stroke="transparent"
      style={{ cursor: 'move' }} onPointerDown={(e) => onDown(e, n.id)} />
  );

  let shape;
  if (n.type === 'rect' || n.type === 'frame') {
    shape = <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.radius} ry={n.radius} fill={fill} stroke={stroke} strokeWidth={sw} opacity={n.opacity} />;
  } else if (n.type === 'ellipse') {
    shape = <ellipse cx={c.x} cy={c.y} rx={n.w / 2} ry={n.h / 2} fill={fill} stroke={stroke} strokeWidth={sw} opacity={n.opacity} />;
  } else if (n.type === 'line') {
    shape = <line x1={n.x} y1={n.y + n.h / 2} x2={n.x + n.w} y2={n.y + n.h / 2} stroke={n.stroke} strokeWidth={Math.max(1, n.strokeWidth)} strokeLinecap="round" opacity={n.opacity} />;
  } else if (n.type === 'text') {
    shape = (
      <foreignObject x={n.x} y={n.y} width={n.w} height={n.h} opacity={editing ? 0 : n.opacity} style={{ overflow: 'visible' }}>
        <div xmlns="http://www.w3.org/1999/xhtml" style={{
          width: '100%', minHeight: '100%', color: n.color, fontSize: n.fontSize, fontWeight: n.fontWeight,
          textAlign: n.align, lineHeight: 1.25, fontFamily: 'Inter, system-ui, sans-serif',
          whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'none',
        }}>{n.text || ' '}</div>
      </foreignObject>
    );
  }

  return (
    <g transform={transform}>
      {n.type === 'frame' && (
        <text x={n.x} y={n.y - 6 / 1} fontSize={11} fill="#8a857a" style={{ userSelect: 'none', pointerEvents: 'none' }} fontFamily="Inter, sans-serif">{n.name}</text>
      )}
      <g style={{ pointerEvents: 'none' }}>{shape}</g>
      {n.type === 'line'
        ? <line x1={n.x} y1={n.y + n.h / 2} x2={n.x + n.w} y2={n.y + n.h / 2} stroke="transparent" strokeWidth={12} style={{ cursor: 'move' }} onPointerDown={(e) => onDown(e, n.id)} />
        : hit}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
function OutlinePoly({ node, cam, className }) {
  const pts = nodeCorners(node).map((p) => worldToScreen(p, cam));
  return <polygon className={className} points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />;
}

function GroupBox({ box, cam }) {
  const tl = worldToScreen({ x: box.minX, y: box.minY }, cam);
  const br = worldToScreen({ x: box.maxX, y: box.maxY }, cam);
  return <rect className="ed-selbox" x={tl.x} y={tl.y} width={br.x - tl.x} height={br.y - tl.y} />;
}

function SelectionFrame({ node, cam, onHandleDown, onRotateDown }) {
  const corners = nodeCorners(node).map((p) => worldToScreen(p, cam));
  const hpos = handlePositions(node);
  const handlesScreen = Object.fromEntries(Object.entries(hpos).map(([k, v]) => [k, worldToScreen(v, cam)]));
  // rotation knob: out from the top edge midpoint along the box's "up" normal
  const topMid = handlesScreen.n;
  const up = rotate(0, -1, node.rotation || 0);
  const rotKnob = { x: topMid.x + up.x * 22, y: topMid.y + up.y * 22 };

  return (
    <g>
      <polygon className="ed-selbox" points={corners.map((p) => `${p.x},${p.y}`).join(' ')} />
      <line className="ed-selbox" x1={topMid.x} y1={topMid.y} x2={rotKnob.x} y2={rotKnob.y} />
      <circle className="ed-rotate" cx={rotKnob.x} cy={rotKnob.y} r={6} onPointerDown={onRotateDown} style={{ cursor: 'grab' }} />
      {Object.entries(handlesScreen).map(([id, p]) => (
        <rect key={id} className="ed-handle" x={p.x - 5} y={p.y - 5} width={10} height={10}
          style={{ cursor: HANDLE_CURSOR[id] }} onPointerDown={(e) => onHandleDown(e, id)} />
      ))}
    </g>
  );
}

/* Inline text editing via a positioned textarea overlay. */
function TextEditor({ node, cam, store }) {
  const ref = useRef(null);
  const tl = worldToScreen({ x: node.x, y: node.y }, cam);
  useEffect(() => {
    const el = ref.current;
    el.focus();
    el.select();
  }, [node.id]);
  return (
    <textarea
      ref={ref}
      className="ed-text-editor"
      defaultValue={node.text}
      style={{
        left: tl.x, top: tl.y, width: node.w * cam.zoom, height: node.h * cam.zoom,
        fontSize: node.fontSize * cam.zoom, fontWeight: node.fontWeight, textAlign: node.align,
        color: node.color, lineHeight: 1.25,
        transform: `rotate(${node.rotation || 0}deg)`, transformOrigin: 'center',
      }}
      onChange={(e) => { store.pushHistory('text-' + node.id); store.updateNodes({ [node.id]: { text: e.target.value } }); }}
      onBlur={() => { store.endCoalesce(); store.setEditing(null); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.currentTarget.blur(); }
        e.stopPropagation();
      }}
    />
  );
}
