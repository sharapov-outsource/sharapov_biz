/* ==========================================================================
   geometry.js — pure math helpers for the canvas editor
   Coordinate systems:
     - "world"  : the infinite document space shapes live in
     - "screen" : pixels inside the canvas <svg> (origin top-left)
   camera = { x, y, zoom }  where (x,y) is the world point shown at screen 0,0
   and zoom is screen-pixels per world-unit.
   ========================================================================== */

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const toRad = (deg) => (deg * Math.PI) / 180;
export const toDeg = (rad) => (rad * 180) / Math.PI;

/** Rotate a vector (x,y) around the origin by `deg` degrees (clockwise on screen). */
export function rotate(x, y, deg) {
  const r = toRad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
}

export const nodeCenter = (n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

/** The four corners of a node in world space, accounting for rotation. TL,TR,BR,BL. */
export function nodeCorners(n) {
  const c = nodeCenter(n);
  const hw = n.w / 2;
  const hh = n.h / 2;
  const rot = n.rotation || 0;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([lx, ly]) => {
    const p = rotate(lx, ly, rot);
    return { x: c.x + p.x, y: c.y + p.y };
  });
}

/** Axis-aligned bounding box (world) of a possibly-rotated node. */
export function nodeAABB(n) {
  const pts = nodeCorners(n);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** AABB union for a list of nodes. */
export function unionAABB(nodes) {
  if (!nodes.length) return null;
  let b = nodeAABB(nodes[0]);
  for (let i = 1; i < nodes.length; i++) {
    const o = nodeAABB(nodes[i]);
    b = {
      minX: Math.min(b.minX, o.minX),
      minY: Math.min(b.minY, o.minY),
      maxX: Math.max(b.maxX, o.maxX),
      maxY: Math.max(b.maxY, o.maxY),
    };
  }
  return b;
}

/** Is world point (wx,wy) inside the node's (rotated) box? */
export function pointInNode(n, wx, wy) {
  const c = nodeCenter(n);
  const local = rotate(wx - c.x, wy - c.y, -(n.rotation || 0));
  return Math.abs(local.x) <= n.w / 2 && Math.abs(local.y) <= n.h / 2;
}

export function worldToScreen(p, cam) {
  return { x: (p.x - cam.x) * cam.zoom, y: (p.y - cam.y) * cam.zoom };
}
export function screenToWorld(p, cam) {
  return { x: p.x / cam.zoom + cam.x, y: p.y / cam.zoom + cam.y };
}

export function rectsIntersect(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

// Resize handle anchor fractions (0=left/top, 1=right/bottom, 0.5=middle).
export const HANDLE_FRAC = {
  nw: [0, 0], n: [0.5, 0], ne: [1, 0],
  w: [0, 0.5], e: [1, 0.5],
  sw: [0, 1], s: [0.5, 1], se: [1, 1],
};

/** World positions of the 8 resize handles for a node. */
export function handlePositions(n) {
  const c = nodeCenter(n);
  const rot = n.rotation || 0;
  const out = {};
  for (const [id, [fx, fy]] of Object.entries(HANDLE_FRAC)) {
    const lx = fx * n.w - n.w / 2;
    const ly = fy * n.h - n.h / 2;
    const p = rotate(lx, ly, rot);
    out[id] = { x: c.x + p.x, y: c.y + p.y };
  }
  return out;
}

/**
 * Resize `start` (the node as it was when the gesture began) by dragging
 * `handle` to world point P. The opposite handle stays fixed. Works for any
 * rotation. `keepAspect` locks the aspect ratio for corner handles.
 */
export function resizeNode(start, handle, P, keepAspect) {
  const [hx, hy] = HANDLE_FRAC[handle];
  const rot = start.rotation || 0;
  const c = nodeCenter(start);

  // World position of the fixed (opposite) handle.
  const ax = 1 - hx;
  const ay = 1 - hy;
  const aLocal = rotate(ax * start.w - start.w / 2, ay * start.h - start.h / 2, rot);
  const anchor = { x: c.x + aLocal.x, y: c.y + aLocal.y };

  // Pointer expressed in the node's unrotated local frame, relative to anchor.
  const rel = rotate(P.x - anchor.x, P.y - anchor.y, -rot);

  const sx = hx === 1 ? 1 : hx === 0 ? -1 : 0;
  const sy = hy === 1 ? 1 : hy === 0 ? -1 : 0;

  let nw = sx !== 0 ? rel.x * sx : start.w;
  let nh = sy !== 0 ? rel.y * sy : start.h;

  if (keepAspect && sx !== 0 && sy !== 0) {
    const ar = start.w / start.h;
    if (Math.abs(nw) > Math.abs(nh) * ar) nh = nw / ar;
    else nw = nh * ar;
  }
  nw = Math.max(1, nw);
  nh = Math.max(1, nh);

  // New center = anchor + offset toward the dragged side, rotated back to world.
  const off = rotate((sx * nw) / 2, (sy * nh) / 2, rot);
  const cx = anchor.x + off.x;
  const cy = anchor.y + off.y;
  return { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
}
