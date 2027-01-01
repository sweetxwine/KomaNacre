// The only file that talks to the Windows host. Messages are plain objects:
// the app sends { action, ... } and the host replies with { type, ... }.
const webview = globalThis.chrome?.webview;
const handlers = new Map();

export const isDesktop = !!webview;

export function send(action, body = {}) {
  if (!webview) return false;
  webview.postMessage(JSON.stringify({ ...body, action }));
  return true;
}

export function on(type, handler) {
  handlers.set(type, handler);
}

webview?.addEventListener('message', event => {
  const message = event.data;
  if (message && typeof message === 'object') handlers.get(message.type)?.(message);
});
