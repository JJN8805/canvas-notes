const PATHS = {
  text: <path d="M4 5.5V4h12v1.5M10 4v12M7.5 16h5" />,
  image: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <circle cx="7.5" cy="8" r="1.3" />
      <path d="M3.5 14l4-4 3 3 2-2 4 4" />
    </>
  ),
  checklist: (
    <>
      <rect x="3" y="3.5" width="5" height="5" rx="1" />
      <path d="M11 6h6M11 14h6" />
      <rect x="3" y="11.5" width="5" height="5" rx="1" />
      <path d="M4.3 14l1 1 1.6-1.8" />
    </>
  ),
  code: <path d="M7 6l-4 4 4 4M13 6l4 4-4 4" />,
  table: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <path d="M3 8h14M3 12h14M8 4v12" />
    </>
  ),
  audio: (
    <>
      <path d="M4 8v4M7 5.5v9M10 3.5v13M13 6.5v7M16 8.5v3" />
    </>
  ),
  mic: (
    <>
      <rect x="7.5" y="3" width="5" height="9" rx="2.5" />
      <path d="M5 10a5 5 0 0 0 10 0M10 15v2.5" />
    </>
  ),
  pdf: (
    <>
      <path d="M5 3h6l4 4v10H5z" />
      <path d="M11 3v4h4" />
      <path d="M7.5 13.5h5M7.5 11h5" />
    </>
  ),
  book: (
    <>
      <path d="M10 5.2C8.6 4.2 6.6 3.8 4 4v11c2.6-.2 4.6.2 6 1.2 1.4-1 3.4-1.4 6-1.2V4c-2.6-.2-4.6.2-6 1.2z" />
      <path d="M10 5.2v10" />
    </>
  ),
  chat: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6A1.5 1.5 0 0 1 14.5 13H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5v-6z" />,
  sparkle: (
    <>
      <path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6L10 3z" />
      <path d="M15.5 14.5v3M14 16h3" />
    </>
  ),
  puzzle: <path d="M4 8h3a1.5 1.5 0 1 1 3 0h3v3a1.5 1.5 0 1 1 0 3v3H4v-3a1.5 1.5 0 1 0 0-3V8z" />,
  back: <path d="M12 5l-5 5 5 5" />,
  plus: <path d="M10 4v12M4 10h12" />,
  minus: <path d="M4 10h12" />,
  trash: <path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" />,
  copy: (
    <>
      <rect x="7" y="7" width="9" height="9" rx="1.5" />
      <path d="M13 7V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2" />
    </>
  ),
  layer: (
    <>
      <path d="M10 3l7 4-7 4-7-4 7-4z" />
      <path d="M3 11l7 4 7-4" />
    </>
  ),
  undo: <path d="M7 8H13a4 4 0 0 1 0 8h-3M7 8l3-3M7 8l3 3" />,
  redo: <path d="M13 8H7a4 4 0 0 0 0 8h3M13 8l-3-3M13 8l-3 3" />,
  link: <path d="M8.5 11.5l3-3M7 9.5L5.5 11a2.5 2.5 0 0 0 3.5 3.5L10.5 13M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7" />,
  select: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="2" strokeDasharray="2.5 2.5" />
      <path d="M7 10l2 2 4-4" />
    </>
  ),
  sync: <path d="M15.5 8A6 6 0 0 0 5 6M4.5 12A6 6 0 0 0 15 14M5 3v3h3M15 17v-3h-3" />,
  search: (
    <>
      <circle cx="9" cy="9" r="5" />
      <path d="M13 13l3.5 3.5" />
    </>
  ),
  star: <path d="M10 3l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.3l5-.7z" />,
  archive: <path d="M3 4.5h14v3.5H3zM4.2 8v7.5a1 1 0 001 1h9.6a1 1 0 001-1V8M8 11.2h4" />,
  sticky: <path d="M4 4h12v8l-4 4H4zM12 16v-4h4" />,
  frame: <rect x="3" y="3" width="14" height="14" rx="1.5" strokeDasharray="2.5 2" />,
  draw: <path d="M4 16l1-4L14 3l3 3-9 9-4 1zM12 5l3 3" />,
  settings: (
    <>
      <path d="M8.4 3h3.2l.5 2 1.4.8 2-.6 1.6 2.8-1.5 1.4v1.6l1.5 1.4-1.6 2.8-2-.6-1.4.8-.5 2H8.4l-.5-2-1.4-.8-2 .6-1.6-2.8L4.4 11V9.4L2.9 8l1.6-2.8 2 .6 1.4-.8z" />
      <circle cx="10" cy="10.2" r="2.3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="14" height="12.5" rx="1.8" />
      <path d="M3 8.5h14M7 3v3M13 3v3" />
    </>
  ),
  widget: (
    <>
      <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.3" />
      <rect x="11" y="3.5" width="5.5" height="5.5" rx="1.3" />
      <rect x="3.5" y="11" width="5.5" height="5.5" rx="1.3" />
      <path d="M13.8 11v5.5M11 13.8h5.5" />
    </>
  ),
  bell: (
    <>
      <path d="M5 14.5V9a5 5 0 0110 0v5.5l1.2 1.5H3.8z" />
      <path d="M8.3 17.5a1.8 1.8 0 003.4 0" />
    </>
  ),
  repeat: (
    <>
      <path d="M4 9.5V8a3 3 0 013-3h8.5M13.5 2.5L16 5l-2.5 2.5" />
      <path d="M16 10.5V12a3 3 0 01-3 3H4.5M6.5 17.5L4 15l2.5-2.5" />
    </>
  ),
  today: (
    <>
      <rect x="3" y="4.5" width="14" height="12.5" rx="1.8" />
      <path d="M3 8.5h14M7 3v3M13 3v3" />
      <circle cx="10" cy="12.7" r="1.2" fill="currentColor" />
    </>
  ),
  history: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4l2.8 1.8" />
    </>
  ),
  export: <path d="M10 13V3.5M6.5 7L10 3.5 13.5 7M4 11.5V16h12v-4.5" />,
  download: <path d="M10 3.5V13M6.5 9.5L10 13l3.5-3.5M4 16.5h12" />,
  template: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="1.8" />
      <path d="M3 7.5h14M8 7.5V17" />
    </>
  ),
  pages: <path d="M5 3h7l3.5 3.5V17H5zM12 3v3.5h3.5M7.5 10h5M7.5 13h5" />,
  folder: <path d="M3 6a1 1 0 0 1 1-1h4l2 2h6a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  tag: (
    <>
      <path d="M3 10.5V4h6.5l7.5 7.5-6 6z" />
      <circle cx="6.8" cy="7.3" r="1" />
    </>
  ),
  outline: <path d="M4 5h12M7 10h9M10 15h6" />,
  graph: (
    <>
      <circle cx="10" cy="5" r="2" />
      <circle cx="5" cy="14.5" r="2" />
      <circle cx="15" cy="14.5" r="2" />
      <path d="M9 6.8L6 12.8M11 6.8l3 6M7 14.5h6" />
    </>
  ),
  command: <path d="M7 7h6v6H7zM7 7V5.5A1.5 1.5 0 1 0 5.5 7H7M13 7h1.5A1.5 1.5 0 1 0 13 5.5V7M7 13H5.5A1.5 1.5 0 1 0 7 14.5V13M13 13v1.5a1.5 1.5 0 1 0 1.5-1.5H13" />,
  user: (
    <>
      <circle cx="10" cy="7" r="3.2" />
      <path d="M3.8 17a6.2 6.2 0 0 1 12.4 0" />
    </>
  ),
  palette: (
    <>
      <path d="M10 3a7 7 0 1 0 0 14c1.3 0 1.7-.9 1.2-1.7-.5-1 .1-2.1 1.3-2.1H14a3 3 0 0 0 3-3C17 6.1 13.9 3 10 3z" />
      <circle cx="6.8" cy="9" r=".9" fill="currentColor" />
      <circle cx="9.5" cy="6.4" r=".9" fill="currentColor" />
      <circle cx="13" cy="7.2" r=".9" fill="currentColor" />
    </>
  ),
  sun: (
    <>
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 2.8v1.6M10 15.6v1.6M2.8 10h1.6M15.6 10h1.6M4.9 4.9l1.1 1.1M14 14l1.1 1.1M4.9 15.1L6 14M14 6l1.1-1.1" />
    </>
  ),
  moon: <path d="M16.5 11.8A6.6 6.6 0 0 1 8.2 3.5a6.6 6.6 0 1 0 8.3 8.3z" />,
  monitor: (
    <>
      <rect x="2.5" y="3.5" width="15" height="10" rx="1.6" />
      <path d="M7 17h6M10 13.5V17" />
    </>
  ),
  database: (
    <>
      <ellipse cx="10" cy="5" rx="6" ry="2.4" />
      <path d="M4 5v10c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V5M4 10c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9.2v4.6M10 6.4v.2" />
    </>
  ),
  edit: <path d="M4 16l1-4L14 3l3 3-9 9zM12 5l3 3" />,
  pin: <path d="M7.5 3h5l-.7 4.2 2.7 2.8v1.5H5.5V10l2.7-2.8zM10 11.5V17" />,
  card: (
    <>
      <rect x="3" y="3.5" width="14" height="13" rx="1.8" />
      <path d="M3 11l3.6-3.2 3 2.7 2.2-1.8L17 12M6.5 14.2h4" />
    </>
  ),
  close: <path d="M5 5l10 10M15 5L5 15" />,
  check: <path d="M4 10.5l4 4 8-9" />,
  keyboard: (
    <>
      <rect x="2.5" y="5" width="15" height="10" rx="1.6" />
      <path d="M5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01M6 12h8" />
    </>
  ),
  chevron: <path d="M6 8l4 4 4-4" />,
  sidebar: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <path d="M8 4v12" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 016 0V9" />
    </>
  ),
  map: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <rect x="9" y="9" width="6" height="5" rx="1" />
    </>
  ),
  open: <path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M11 4h5v5M16 4l-7 7" />,
  scissors: (
    <>
      <circle cx="5.5" cy="14.5" r="2" />
      <circle cx="5.5" cy="5.5" r="2" />
      <path d="M7 7l9 7M7 13l9-7" />
    </>
  ),
  clipboard: (
    <>
      <rect x="4.5" y="4" width="11" height="13" rx="1.5" />
      <path d="M8 4V3h4v1M7.5 9h5M7.5 12.5h5" />
    </>
  ),
  header: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <path d="M3 8h14M6 6h4" />
    </>
  ),
  fill: (
    <>
      <rect x="3.5" y="4" width="13" height="12" rx="1.5" />
      <path d="M6 7h8M6 10h8M6 13h5" />
    </>
  ),
  branch: (
    <>
      <rect x="2.5" y="3" width="7" height="6" rx="1.2" />
      <rect x="11" y="11" width="6.5" height="6" rx="1.2" />
      <path d="M6 9v5h5" />
    </>
  ),
  rowplus: (
    <>
      <rect x="3" y="3.5" width="14" height="7" rx="1.2" />
      <path d="M3 7h14M10 13v4M8 15h4" />
    </>
  ),
  rowminus: (
    <>
      <rect x="3" y="3.5" width="14" height="7" rx="1.2" />
      <path d="M3 7h14M8 15h4" />
    </>
  ),
  colplus: (
    <>
      <rect x="3.5" y="3" width="7" height="14" rx="1.2" />
      <path d="M7 3v14M13 10h4M15 8v4" />
    </>
  ),
  colminus: (
    <>
      <rect x="3.5" y="3" width="7" height="14" rx="1.2" />
      <path d="M7 3v14M13 10h4" />
    </>
  ),
  play: <path d="M7 4.5l9 5.5-9 5.5z" />,
  pause: <path d="M7 4.5v11M13 4.5v11" />,
  sound: <path d="M4 8h2.5L10 5v10l-3.5-3H4zM13 7.5a3.5 3.5 0 010 5M15 5.5a6.5 6.5 0 010 9" />,
  bullets: <path d="M8 5.5h9M8 10h9M8 14.5h9M3.6 5.5h.01M3.6 10h.01M3.6 14.5h.01" />,
  numbers: <path d="M8 5.5h9M8 10h9M8 14.5h9M3.5 4.5l1-.7v3.4M3 9.2h2l-2 2.6h2.2M3 14.2h2l-1 1 1 1H3" />,
  quote: <path d="M4 7.5c0-1.4 1-2.5 2.6-2.8M4 7.5v3.5h3.5V7.5H4zM11 7.5c0-1.4 1-2.5 2.6-2.8M11 7.5v3.5h3.5V7.5H11z" />,
  eraser: <path d="M4 13l7-7 5 5-5 5H7zM9 8l5 5M11 16h6" />,
  insert: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="2" />
      <path d="M10 6.5v7M6.5 10h7" />
    </>
  ),
  done: <path d="M4 10.5l4 4 8-9" />,
  move: <path d="M10 3v14M3 10h14M7.5 5.5L10 3l2.5 2.5M7.5 14.5L10 17l2.5-2.5M5.5 7.5L3 10l2.5 2.5M14.5 7.5L17 10l-2.5 2.5" />,
  unlock: (
    <>
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 015.6-1.5" />
    </>
  ),
  rename: <path d="M3 15.5h14M5 12l7.5-7.5 3 3L8 15H5z" />,
  eye: (
    <>
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.3" />
    </>
  ),
  swap: <path d="M4 7h11M12 4l3 3-3 3M16 13H5M8 10l-3 3 3 3" />,
  swatch: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 3.5v13M3.5 10h13" />
    </>
  ),
  focus: (
    <>
      <path d="M3.5 7V4.5H6M14 4.5h2.5V7M16.5 13v2.5H14M6 15.5H3.5V13" />
    </>
  ),
  workspace: (
    <>
      <rect x="3" y="4" width="6.5" height="5.5" rx="1.2" />
      <rect x="10.5" y="4" width="6.5" height="5.5" rx="1.2" />
      <rect x="3" y="10.5" width="14" height="5.5" rx="1.2" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS | 'more' | 'grip';

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  if (name === 'more') {
    return (
      <svg viewBox="0 0 20 20" width={size} height={size} fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="10" r="1.5" />
        <circle cx="10" cy="10" r="1.5" />
        <circle cx="15" cy="10" r="1.5" />
      </svg>
    );
  }
  if (name === 'grip') {
    return (
      <svg viewBox="0 0 20 20" width={size} height={size} fill="currentColor" aria-hidden="true">
        {[5, 10, 15].map((y) => (
          <g key={y}>
            <circle cx="7" cy={y} r="1.4" />
            <circle cx="13" cy={y} r="1.4" />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
