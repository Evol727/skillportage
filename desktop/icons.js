const paths = {
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  matrix: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  folder: 'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z M3 10h18',
  plus: 'M12 5v14 M5 12h14',
  close: 'M6 6l12 12M6 18L18 6',
  refresh: 'M20 10a8 8 0 1 0 0 5 M20 4v6h-6',
  check: 'M5 12l4 4 10-10',
  audit: 'M20 12a8 8 0 1 1-8-8M9 11l3 3 9-10M18 18l4 4',
  up: 'M12 19V5M6 11l6-6 6 6',
  sync: 'M4 8h16l-5-5 M20 16H4l5 5',
  undo: 'M4 10a8 8 0 1 1 1 7M4 4v6h6M12 8v5l3 2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15.5 15.5L21 21',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  warn: 'M11 4q1-2 2 0l9 16H2zM12 10v4M12 17v.1',
  next: 'M9 5l7 7-7 7',
  moon: 'M20 15a9 9 0 1 1-11-11 9 9 0 0 0 11 11z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17v.1',
  columns: 'M3 5h18v14H3zM9 5v14M15 5v14',
  codex: 'M8 18h9a5 5 0 1 0 .2-10 6 6 0 0 0-11.7 1A4.6 4.6 0 0 0 8 18 M8 10l2 2-2 2 M13 14h3',
  claude: 'M12 2v20M2 12h20M5 5l14 14M5 19L19 5M8 3l8 18M3 8l18 8M3 16l18-8M8 21l8-18',
  cursor: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M3 7l9 15',
  gemini: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z',
  copilot:
    'M4 10l-1 3v4q9 7 18 0v-4l-1-3M4 9V7q0-4 8-2 8-2 8 2v2q-6 4-8-2-2 6-8 2z M9 14v2M15 14v2',
  antigravity: 'M3 18Q8 15 9 8q3-9 6 0 1 7 6 10 M7 19l5-4 5 4',
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(k, v)
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name] || paths.layers)
  svg.append(path)
  return svg
}
export function badge(a) {
  const box = document.createElement('span')
  box.className = 'badge ' + a.id
  if (['codex', 'cursor', 'claude', 'gemini', 'copilot', 'antigravity'].includes(a.id))
    box.append(icon(a.id))
  else box.textContent = a.id === 'deepseek' ? 'DS' : a.label.slice(0, 2).toUpperCase()
  return box
}
