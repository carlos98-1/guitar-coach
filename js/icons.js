// Line icons (SVG) instead of emojis.
const P = {
  hoy: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  afinador: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.5"/>',
  canciones: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  acordes: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9.5 3v18M14.5 3v18M5 8h14M5 13h14"/><circle cx="14.5" cy="10.5" r="1.3" fill="currentColor"/>',
  juego: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/>',
  luna: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  parlante: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  lapiz: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  buscar: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  reloj: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  diana: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  bajar: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  subir: '<path d="M12 20V8M7 13l5-5 5 5M5 4h14"/>',
  flecha: '<path d="M9 6l6 6-6 6"/>',
  volver: '<path d="M15 6l-6 6 6 6"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  pausa: '<path d="M8 5v14M16 5v14"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  abrir: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  tuerca: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  pantalla: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
};
export const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

// Guitar illustration for the home screen.
export const GUITAR = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <g transform="rotate(38 60 60)">
    <rect x="55" y="2" width="10" height="16" rx="3" style="fill:var(--accent-ink)"/>
    <g style="fill:var(--accent-ink)"><circle cx="52.5" cy="6" r="1.8"/><circle cx="52.5" cy="11" r="1.8"/><circle cx="52.5" cy="16" r="1.8"/><circle cx="67.5" cy="6" r="1.8"/><circle cx="67.5" cy="11" r="1.8"/><circle cx="67.5" cy="16" r="1.8"/></g>
    <rect x="56.5" y="17" width="7" height="50" style="fill:color-mix(in srgb, var(--accent-ink) 85%, var(--accent))"/>
    <path d="M60 55c-11 0-17 7-17 15 0 4.5 2.3 7.4 2.3 10.2-6 2.8-10.3 8.8-10.3 16.2 0 11 10.6 18 25 18s25-7 25-18c0-7.4-4.3-13.4-10.3-16.2 0-2.8 2.3-5.7 2.3-10.2 0-8-6-15-17-15z" style="fill:var(--accent-ink)" opacity=".95"/>
    <circle cx="60" cy="76" r="7" style="fill:var(--accent)"/>
    <rect x="52" y="98" width="16" height="3.5" rx="1.5" style="fill:var(--accent)"/>
    <path d="M57.8 18v82M59.3 18v82M60.7 18v82M62.2 18v82" style="stroke:var(--accent)" stroke-width=".5" opacity=".6"/>
  </g></svg>`;
