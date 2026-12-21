import type { JSX } from 'preact';

const P: Record<string, JSX.Element> = {
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  eye: <><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <><path d="M2.5 12s3.5-6.5 9.5-6.5c2 0 3.7.7 5 1.6M21.5 12s-3.5 6.5-9.5 6.5c-2 0-3.7-.7-5-1.6" /><path d="M4 20 20 4" /></>,
  layers: <><path d="M12 3.5 3 8l9 4.5L21 8z" /><path d="M3 12.5l9 4.5 9-4.5" /><path d="M3 16.5l9 4.5 9-4.5" opacity=".55" /></>,
  scalpel: <><path d="M3.5 20.5 13 11" /><path d="M13 11l2.2 2.2L21 4.5c-1.8.2-5.5 2.2-8 6.5z" /></>,
  pointer: <><path d="M6 3.5 18 12l-5.2 1.2L10 19z" /></>,
  focus: <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /><circle cx="12" cy="12" r="2.2" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>,
  redo: <><path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></>,
  home: <><path d="M3.5 11 12 4l8.5 7" /><path d="M6 9.5V20h12V9.5" /></>,
  tag: <><path d="M3.5 12.2V4h8.2l8.8 8.8-8.2 8.2z" /><circle cx="8" cy="8.5" r="1.3" /></>,
  slice: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M2 12h20" /></>,
  explode: <><rect x="9.5" y="9.5" width="5" height="5" rx="1" /><path d="M5 5l2.5 2.5M19 5l-2.5 2.5M5 19l2.5-2.5M19 19l-2.5-2.5" /><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.4" /><circle cx="12" cy="16.8" r=".6" fill="currentColor" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  chevDown: <path d="M6 9l6 6 6-6" />,
  chevRight: <path d="M9 6l6 6-6 6" />,
  cap: <><path d="M2 9.5 12 5l10 4.5L12 14z" /><path d="M6 11.5v4.5c0 1.4 2.7 3 6 3s6-1.6 6-3v-4.5" /><path d="M22 9.5V15" /></>,
  pin: <><path d="M12 21s-6.5-5.6-6.5-10.8a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" /><circle cx="12" cy="10.2" r="2.3" /></>,
  cube: <><path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z" /><path d="M12 21V12M20.5 7.5 12 12 3.5 7.5" /></>,
  reset: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4.5h4.5" /></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20" opacity=".0" /></>,
  link: <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.3-1.6-1.3-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" /><circle cx="7.5" cy="11" r="1" fill="currentColor" /><circle cx="10" cy="7.3" r="1" fill="currentColor" /><circle cx="14.5" cy="7.3" r="1" fill="currentColor" /></>,
  flip: <><path d="M7 4v16M17 4v16" opacity=".35" /><path d="M4 9l3-3 3 3M14 15l3 3 3-3" /></>,
  tree: <><path d="M5 4v14a2 2 0 0 0 2 2h3M5 9h5M5 14h5" /><rect x="11" y="7" width="9" height="4" rx="1" /><rect x="11" y="12" width="9" height="4" rx="1" /><rect x="11" y="18" width="9" height="4" rx="1" opacity=".0" /></>,
  sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  sidebarLeft: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" /></>,
};

export function Icon({ name, size = 18, class: cls }: { name: keyof typeof P | string; size?: number; class?: string }) {
  return (
    <svg class={'ico ' + (cls ?? '')} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {P[name] ?? null}
    </svg>
  );
}
