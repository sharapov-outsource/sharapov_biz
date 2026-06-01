/* exporters.js — serialize the document to SVG / PNG / JSON. */
import { nodeCenter, unionAABB } from './geometry.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function nodeToSVG(n) {
  const c = nodeCenter(n);
  const tr = n.rotation ? ` transform="rotate(${n.rotation} ${c.x} ${c.y})"` : '';
  const fill = n.hasFill ? n.fill : 'none';
  const stroke = n.hasStroke ? n.stroke : 'none';
  const sw = n.hasStroke ? n.strokeWidth : 0;
  const op = ` opacity="${n.opacity}"`;
  if (n.type === 'rect' || n.type === 'frame')
    return `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.radius || 0}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${op}${tr}/>`;
  if (n.type === 'ellipse')
    return `<ellipse cx="${c.x}" cy="${c.y}" rx="${n.w / 2}" ry="${n.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${op}${tr}/>`;
  if (n.type === 'line')
    return `<line x1="${n.x}" y1="${n.y + n.h / 2}" x2="${n.x + n.w}" y2="${n.y + n.h / 2}" stroke="${n.stroke}" stroke-width="${Math.max(1, n.strokeWidth)}" stroke-linecap="round"${op}${tr}/>`;
  if (n.type === 'text') {
    const div = `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;color:${n.color};font-size:${n.fontSize}px;font-weight:${n.fontWeight};text-align:${n.align};line-height:1.25;font-family:Inter,system-ui,sans-serif;white-space:pre-wrap;word-break:break-word">${esc(n.text || '')}</div>`;
    return `<foreignObject x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}"${op}${tr}>${div}</foreignObject>`;
  }
  return '';
}

export function toSVGString(state, pad = 20) {
  const list = state.order.map((id) => state.nodes[id]).filter((n) => n && !n.hidden);
  const box = list.length ? unionAABB(list) : { minX: 0, minY: 0, maxX: 400, maxY: 300 };
  const x = box.minX - pad;
  const y = box.minY - pad;
  const w = box.maxX - box.minX + pad * 2;
  const h = box.maxY - box.minY + pad * 2;
  const body = list.map(nodeToSVG).join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">\n  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff"/>\n  ${body}\n</svg>`;
}

export function download(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJSON(state) {
  download('design.json', JSON.stringify({ nodes: state.nodes, order: state.order }, null, 2), 'application/json');
}

export function exportSVG(state) {
  download('design.svg', toSVGString(state), 'image/svg+xml');
}

export async function exportPNG(state, scale = 2) {
  const svg = toSVGString(state);
  const m = svg.match(/width="([\d.]+)" height="([\d.]+)"/);
  const w = parseFloat(m[1]);
  const h = parseFloat(m[2]);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  await new Promise((res) => canvas.toBlob((b) => { download('design.png', b, 'image/png'); res(); }, 'image/png'));
}
