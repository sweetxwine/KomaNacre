import { send, on } from './bridge.js';

const waitingFor = new Map();
let counter = 0;

/** Asks the app to fetch public text, which the page itself may not do. Resolves to [{ url, text, error }]. */
export function fetchText(urls) {
  return new Promise(resolve => {
    const id = 'f' + ++counter;
    if (!send('fetch-text', { id, urls })) return resolve([]);
    waitingFor.set(id, resolve);
  });
}
on('fetch-result', ({ id, results }) => {
  waitingFor.get(id)?.(Array.isArray(results) ? results : []);
  waitingFor.delete(id);
});

/** Reads an RSS or Atom feed into [{ id, title, url }]. Throws when it is neither. */
export function parseFeed(text) {
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('Not a feed');
  return [...xml.getElementsByTagName('*')].filter(n => n.localName === 'item' || n.localName === 'entry').slice(0, 30).map(entry => {
    const child = test => [...entry.children].find(test);
    const link = child(n => n.localName === 'link' && (!n.getAttribute('rel') || n.getAttribute('rel') === 'alternate'));
    const url = (link?.getAttribute('href') || link?.textContent || '').trim();
    return { id: (child(n => n.localName === 'guid' || n.localName === 'id')?.textContent || url).trim(), title: (child(n => n.localName === 'title')?.textContent || '').trim(), url };
  }).filter(item => item.id && item.url);
}

const RELEASES = 'https://api.github.com/repos/sweetxwine/KomaNacre/releases/latest';
export const newer = (a, b) => {
  const parts = v => String(v).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
/** Resolves to { version, url } when a newer release exists, '' when up to date, null when unknown. */
export async function findUpdate(current) {
  const [reply] = await fetchText([RELEASES]);
  if (!reply || reply.error) return null;
  try {
    const release = JSON.parse(reply.text);
    return newer(release.tag_name, current) ? { version: String(release.tag_name).replace(/^v/, ''), url: 'https://github.com/sweetxwine/KomaNacre/releases/latest' } : '';
  } catch { return null; }
}
