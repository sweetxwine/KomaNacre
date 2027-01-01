const paths = {
  home: '<path d="M3 3h10v11H3zM16 3h5v6h-5zM16 12h5v9h-5zM3 17h10v4H3z"/>',
  library: '<path d="M4 4v16M8 4v16M12 5l4 14m1-15 4 15"/>',
  offline: '<path d="M12 3v11m-5-4 5 5 5-5M4 17v4h16v-4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5M12 7v5l4 2"/>',
  chart: '<path d="M4 20V10m5 10V4m5 16v-8m5 8V7"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>',
  settings: '<path d="M4 7h10m4 0h2M4 17h2m4 0h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  star: '<path d="m12 3 2.8 5.9 6.2.8-4.6 4.4 1.2 6.4L12 17.4l-5.6 3.1 1.2-6.4L3 9.7l6.2-.8z"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6"/>',
  edit: '<path d="m4 20 1-5L16 4l4 4L9 19z"/>',
  tabs: '<path d="M3 8h18v12H3zM3 8V4h7l2 4"/>',
  full: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  folder: '<path d="M3 20V5h7l2 3h9v12z"/>',
  queue: '<path d="M4 5h16M4 10h16M4 15h7M17 13v7m-3-3 3 3 3-3"/>',
  check: '<path d="m4 12 5 6L20 6"/>',
  export: '<path d="M12 15V4m-5 4 5-5 5 5M4 15v6h16v-6"/>'
};

export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${paths[name] || ''}</svg>`;
