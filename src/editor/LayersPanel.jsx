/* LayersPanel — left panel listing nodes top-to-bottom (top of z-order first). */
import { useState } from 'react';
import { useStore, useEditorState } from './store.js';

const TYPE_GLYPH = { rect: '▭', ellipse: '◯', frame: '⬚', line: '╱', text: 'T' };

export default function LayersPanel() {
  const store = useStore();
  const { nodes, order, selection } = useEditorState();
  const [renaming, setRenaming] = useState(null);
  const [dragId, setDragId] = useState(null);

  const rows = [...order].reverse(); // top layer first

  const onRowDown = (e, id) => {
    if (e.shiftKey) store.toggleInSelection(id);
    else if (!selection.includes(id)) store.select([id]);
  };

  return (
    <div className="ed-panel ed-layers">
      <div className="ed-panel-head">Layers</div>
      <div className="ed-layer-list">
        {rows.length === 0 && <div className="ed-empty">No layers yet</div>}
        {rows.map((id) => {
          const n = nodes[id];
          const active = selection.includes(id);
          return (
            <div
              key={id}
              className={'ed-layer' + (active ? ' is-active' : '') + (dragId === id ? ' is-dragging' : '')}
              draggable
              onDragStart={() => setDragId(id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (dragId && dragId !== id) store.moveInOrder(dragId, id); setDragId(null); }}
              onDragEnd={() => setDragId(null)}
              onPointerDown={(e) => onRowDown(e, id)}
              onDoubleClick={() => setRenaming(id)}
            >
              <span className="ed-layer-glyph">{TYPE_GLYPH[n.type] || '▢'}</span>
              {renaming === id ? (
                <input
                  className="ed-layer-rename"
                  autoFocus
                  defaultValue={n.name}
                  onBlur={(e) => { store.pushHistory(); store.updateNodes({ [id]: { name: e.target.value || n.name } }); setRenaming(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }}
                />
              ) : (
                <span className="ed-layer-name">{n.name}</span>
              )}
              <button
                className={'ed-layer-icon' + (n.locked ? ' is-on' : '')}
                title={n.locked ? 'Unlock' : 'Lock'}
                onClick={(e) => { e.stopPropagation(); store.pushHistory(); store.updateNodes({ [id]: { locked: !n.locked } }); }}
              >{n.locked ? '🔒' : '🔓'}</button>
              <button
                className={'ed-layer-icon' + (n.hidden ? ' is-on' : '')}
                title={n.hidden ? 'Show' : 'Hide'}
                onClick={(e) => { e.stopPropagation(); store.pushHistory(); store.updateNodes({ [id]: { hidden: !n.hidden } }); }}
              >{n.hidden ? '🙈' : '👁'}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
