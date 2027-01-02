import type { IconName } from './menu'

/** Trazos de los iconos del menú, en una cuadrícula de 24 × 24. */
const paths: Record<IconName, string> = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  results: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  tour: 'M3 19l6-11 4 7 2-3 6 7zM16 7a2 2 0 1 0 .01 0',
  destination: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 7.500a2.5 2.5 0 1 0 .01 0',
  article: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3',
  pages: 'M8 3h11v14H8zM5 7v14h11',
  category: 'M3 6h6l2 2h10v11H3z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 8a1 1 0 1 0 .01 0',
  assistant: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.5 18.500h5',
  inbox: 'M3 6h18v12H3zM3 7l9 6 9-6',
  claims: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM12 8v4M12 15.500v.01',
  menu: 'M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01M3 16h18',
  template: 'M4 4h16v5H4zM4 13h7v7H4zM15 13h5v7h-5z',
  redirect: 'M4 18v-4a5 5 0 0 1 5-5h11M16 5l4 4-4 4',
  site: 'M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  users: 'M9 5a3.5 3.5 0 1 0 .01 0M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5.500a3 3 0 0 1 0 6M18 14.500c2 .8 3 2.7 3 5.5',
  area: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  improve: 'M4 19h16M5 15l5-5 4 3 6-7M15 6h5v5',
  key: 'M8 11a4 4 0 1 0 .01 0M11 12l9-9M16 7l3 3M13.500 9.500l2 2',
  logout: 'M10 4H5v16h5M9 12h11M16 8l4 4-4 4',
  other: 'M5 5h14v14H5z',
}

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="cms-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path
        d={paths[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
