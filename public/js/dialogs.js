import { esc } from './util.js';
import { icon } from './icons.js';

let current = null;

/** Opens a dialog. Only one is open at a time, so a new one replaces the old one. */
export function modal(title, body, { wide = false } = {}) {
  closeModal();
  const dialog = document.createElement('dialog');
  dialog.className = 'modal' + (wide ? ' wide' : '');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-action="close" aria-label="Close">${icon('close')}</button></header>${body}`;
  dialog.addEventListener('mousedown', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { dialog.remove(); if (current === dialog) current = null; });
  document.body.append(dialog);
  dialog.showModal();
  (dialog.querySelector('[autofocus]') || dialog.querySelector('input:not([type=hidden]),select,.btn'))?.focus();
  current = dialog;
  return dialog;
}

export function closeModal() { current?.close(); }
export const modalOpen = () => !!current;

export function confirmAction(title, message, label) {
  return new Promise(resolve => {
    const dialog = modal(title, `<p>${esc(message)}</p><footer><button type="button" class="btn" data-answer="no" autofocus>Cancel</button><button type="button" class="btn danger" data-answer="yes">${esc(label)}</button></footer>`);
    let answer = false;
    dialog.addEventListener('click', e => {
      const button = e.target.closest('[data-answer]');
      if (button) { answer = button.dataset.answer === 'yes'; dialog.close(); }
    });
    dialog.addEventListener('close', () => resolve(answer));
  });
}

export function toast(message) {
  let region = document.getElementById('toasts');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toasts'; region.setAttribute('role', 'status');
    document.body.append(region);
  }
  const item = document.createElement('div');
  item.textContent = message;
  region.append(item);
  setTimeout(() => item.remove(), 4200);
}

export const field = (label, name, value = '', type = 'text', attrs = '') =>
  `<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;

export const select = (label, name, options, value) =>
  `<label>${esc(label)}<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

export const check = (label, name, on, hint = '') =>
  `<label class="check"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;
