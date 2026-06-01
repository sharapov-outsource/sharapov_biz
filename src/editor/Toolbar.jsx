/* Toolbar — left vertical tool strip. */
import { useStore, useEditorState } from './store.js';

const TOOLS = [
  { id: 'select', key: 'V', label: 'Move (V)', icon: <path d="M5 3l14 7-6 1.5L9.5 18 5 3z" /> },
  { id: 'frame', key: 'F', label: 'Frame (F)', icon: <path d="M8 3v18M16 3v18M3 8h18M3 16h18" strokeWidth="1.5" fill="none" /> },
  { id: 'rect', key: 'R', label: 'Rectangle (R)', icon: <rect x="4" y="5" width="16" height="14" rx="2" fill="none" strokeWidth="1.7" /> },
  { id: 'ellipse', key: 'O', label: 'Ellipse (O)', icon: <circle cx="12" cy="12" r="8" fill="none" strokeWidth="1.7" /> },
  { id: 'line', key: 'L', label: 'Line (L)', icon: <line x1="4" y1="20" x2="20" y2="4" strokeWidth="1.7" /> },
  { id: 'text', key: 'T', label: 'Text (T)', icon: <path d="M5 5h14M12 5v14M9 19h6" strokeWidth="1.7" fill="none" /> },
  { id: 'hand', key: 'H', label: 'Hand (H)', icon: <path d="M8 11V6a1.5 1.5 0 013 0v4m0-1V5a1.5 1.5 0 013 0v5m0-2a1.5 1.5 0 013 0v6a5 5 0 01-5 5h-1a6 6 0 01-5-3l-2.5-4a1.5 1.5 0 012.5-1.6L11 13" fill="none" strokeWidth="1.4" /> },
];

export default function Toolbar() {
  const store = useStore();
  const { tool } = useEditorState();
  return (
    <div className="ed-toolbar">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={'ed-tool' + (tool === t.id ? ' is-active' : '')}
          title={t.label}
          onClick={() => store.setTool(t.id)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
            {t.icon}
          </svg>
        </button>
      ))}
    </div>
  );
}
