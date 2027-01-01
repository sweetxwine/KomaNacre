import { esc } from './util.js';

const inks = [['#2b2350', '#b79cf0'], ['#123c49', '#8fd0c4'], ['#48243c', '#f0a3b4'], ['#283653', '#a9c4e6'], ['#483023', '#efc07f'], ['#1f3a2d', '#9bd3ad']];

/** A plain typographic cover in the title's own ink colours, for entries without artwork. */
function drawn(title, art) {
  const [dark, light] = inks[(Number(art) || 0) % inks.length];
  const words = String(title).split(/\s+/), lines = [''];
  for (const word of words) {
    const last = lines.length - 1;
    if ((lines[last] + ' ' + word).trim().length <= 11 || !lines[last]) lines[last] = (lines[last] + ' ' + word).trim();
    else if (lines.length < 4) lines.push(word); else break;
  }
  const size = Math.min(lines.length > 3 ? 20 : 26, 250 / Math.max(...lines.map(l => l.length), 1));
  return `<svg viewBox="0 0 160 214" preserveAspectRatio="xMinYMax slice" aria-hidden="true"><path fill="${dark}" d="M0 0h160v214H0z"/><path fill="${light}" d="M0 0h160v62L0 104z"/><path fill="${light}" opacity=".28" d="M0 112 160 70v8L0 120z"/><g fill="${light}" font-family="Bahnschrift,'Arial Narrow',sans-serif" font-weight="700" font-size="${size.toFixed(1)}">${lines.map((l, i) => `<text x="12" y="${198 - (lines.length - 1 - i) * size * 1.05}">${esc(l)}</text>`).join('')}</g></svg>`;
}

export function cover(title, { image = '', saved = false } = {}) {
  const url = title.coverUrl || image;
  return `<span class="cover${saved ? ' on-disk' : ''}">${drawn(title.title, title.art)}${url ? `<img src="${esc(url)}" alt="" loading="lazy" data-cover>` : ''}</span>`;
}

// Inline handlers are blocked by the content policy, so broken covers are removed here.
document.addEventListener('error', e => { if (e.target.matches?.('img[data-cover]')) e.target.remove(); }, true);
