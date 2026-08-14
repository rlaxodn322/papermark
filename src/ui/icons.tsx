import type { Tool } from '../types'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function ToolIcon({ tool }: { tool: Tool }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      {tool === 'select' && <path {...S} d="M5 3l14 8-6 1.6L10.4 19z" />}
      {tool === 'strike' && (
        <g {...S}>
          <path d="M5 12h14" strokeWidth={2.2} />
          <path d="M7 7h10M7 17h10" opacity={0.45} />
        </g>
      )}
      {tool === 'highlight' && (
        <g {...S}>
          <rect x="4" y="9" width="16" height="6" rx="1" fill="currentColor" opacity={0.25} />
          <path d="M4 18h16" strokeWidth={2.4} />
        </g>
      )}
      {tool === 'text' && (
        <g {...S}>
          <path d="M6 6h12M12 6v13M9 19h6" />
        </g>
      )}
      {tool === 'pen' && <path {...S} d="M4 20l3.5-1 9.6-9.6a2 2 0 0 0 0-2.8l-.7-.7a2 2 0 0 0-2.8 0L4 15.5z" />}
      {tool === 'rect' && <rect {...S} x="4" y="6" width="16" height="12" rx="1" />}
      {tool === 'ellipse' && <ellipse {...S} cx="12" cy="12" rx="8" ry="6" />}
      {tool === 'arrow' && (
        <g {...S}>
          <path d="M4 19L19 6" />
          <path d="M19 6h-6M19 6v6" />
        </g>
      )}
      {tool === 'cover' && (
        <g {...S}>
          <rect x="4" y="7" width="16" height="10" rx="1" fill="currentColor" opacity={0.12} />
          <path d="M4 7l16 10" opacity={0.5} />
        </g>
      )}
      {tool === 'number' && (
        <g {...S}>
          <circle cx="12" cy="12" r="8" />
          <path d="M11 9l1.6-.8V16" />
        </g>
      )}
      {tool === 'check' && (
        <g {...S}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M8 12.5l2.6 2.6L16.5 9" />
        </g>
      )}
      {tool === 'note' && (
        <g {...S}>
          <path d="M5 4h14v11l-4 5H5z" fill="currentColor" opacity={0.13} />
          <path d="M5 4h14v11l-4 5H5z" />
          <path d="M15 20v-5h4" />
        </g>
      )}
      {tool === 'stamp' && (
        <g {...S}>
          <rect x="4" y="7" width="16" height="10" rx="2" />
          <path d="M8 12h8" />
        </g>
      )}
    </svg>
  )
}

export function Glyph({
  name,
}: {
  name: 'open' | 'scan' | 'save' | 'print' | 'undo' | 'redo' | 'zoomIn' | 'zoomOut' | 'fit' | 'panel' | 'trash'
}) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
      {name === 'open' && <path {...S} d="M3 7h6l2 2h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />}
      {name === 'scan' && (
        <g {...S}>
          <path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3" />
          <path d="M3 12h18" strokeWidth={2.2} />
        </g>
      )}
      {name === 'save' && (
        <g {...S}>
          <path d="M12 3v11" />
          <path d="M8 10l4 4 4-4" />
          <path d="M4 18v2h16v-2" />
        </g>
      )}
      {name === 'print' && (
        <g {...S}>
          <path d="M7 9V4h10v5" />
          <rect x="4" y="9" width="16" height="7" rx="1" />
          <path d="M7 14h10v6H7z" />
        </g>
      )}
      {name === 'undo' && (
        <g {...S}>
          <path d="M4 10h9a5 5 0 0 1 0 10h-3" />
          <path d="M4 10l4-4M4 10l4 4" />
        </g>
      )}
      {name === 'redo' && (
        <g {...S}>
          <path d="M20 10h-9a5 5 0 0 0 0 10h3" />
          <path d="M20 10l-4-4M20 10l-4 4" />
        </g>
      )}
      {name === 'zoomIn' && (
        <g {...S}>
          <circle cx="11" cy="11" r="6" />
          <path d="M8.5 11h5M11 8.5v5M20 20l-4.5-4.5" />
        </g>
      )}
      {name === 'zoomOut' && (
        <g {...S}>
          <circle cx="11" cy="11" r="6" />
          <path d="M8.5 11h5M20 20l-4.5-4.5" />
        </g>
      )}
      {name === 'fit' && (
        <g {...S}>
          <rect x="4" y="5" width="16" height="14" rx="1" />
          <path d="M8 12h8M8 12l2-2M8 12l2 2M16 12l-2-2M16 12l-2 2" />
        </g>
      )}
      {name === 'panel' && (
        <g {...S}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M14 5v14" />
        </g>
      )}
      {name === 'trash' && (
        <g {...S}>
          <path d="M5 7h14M10 7V5h4v2M6 7l1 13h10l1-13" />
        </g>
      )}
    </svg>
  )
}
