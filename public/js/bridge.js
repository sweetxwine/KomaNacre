// The only file that talks to the app around this page. Messages are plain objects:
// the page sends { action, ... } and the app replies with { type, ... }.
const webview = globalThis.chrome?.webview;
const android = globalThis.KomaAndroid;
const handlers = new Map();

export const isWindows = !!webview;
export const isAndroid = !webview && !!android;
/** False in the plain browser version, which has no reader tabs or downloads. */
export const isApp = isWindows || isAndroid;

export function send(action, body = {}) {
  if (!isApp) return false;
  const message = JSON.stringify({ ...body, action });
  if (webview) webview.postMessage(message); else android.post(message);
  return true;
}

export function on(type, handler) {
  handlers.set(type, handler);
}

const receive = message => { if (message && typeof message === 'object') handlers.get(message.type)?.(message); };
webview?.addEventListener('message', event => receive(event.data));
if (isAndroid) globalThis.__komaReceive = receive;
