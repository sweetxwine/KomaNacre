import { readJson } from './util.js';
import { send } from './bridge.js';
import { backupSoon } from './store.js';

const KEY = 'komanacre.theme.v1', CUSTOM = 'komanacre.custom-palettes.v1', LIGHT = 'komanacre.light-graphics.v1';
export const PARTS = { bg: 'Background', side: 'Sidebar', panel: 'Panels', line: 'Lines', muted: 'Secondary text', text: 'Text', accent: 'Accent' };
const hex = c => /^#[0-9a-f]{6}$/i.test(c || '');

export const presets = {
  violet: { name: 'Nacre violet', bg: '#14141e', side: '#101019', panel: '#1f1e2c', line: '#35344a', muted: '#a09fb6', text: '#f2f0fa', accent: '#aa8bfa' },
  paper: { name: 'Tankobon paper', bg: '#e9ebef', side: '#dfe2e8', panel: '#f8f9fb', line: '#c0c5cf', muted: '#565d6c', text: '#15181f', accent: '#3f4fc4' },
  sakura: { name: 'Sakura ink', bg: '#1e151e', side: '#170f19', panel: '#2b1e2c', line: '#493247', muted: '#c09bb2', text: '#fff0f6', accent: '#ef91bd' },
  ocean: { name: 'Abyss blue', bg: '#101b25', side: '#0b141e', panel: '#182938', line: '#2b4053', muted: '#91adc2', text: '#e5f4ff', accent: '#69bdf5' },
  forest: { name: 'Jade garden', bg: '#131e19', side: '#0e1612', panel: '#1d2b23', line: '#35473a', muted: '#9aaf9e', text: '#edf6ed', accent: '#7acb9b' },
  ember: { name: 'Ember', bg: '#211812', side: '#18110d', panel: '#30241b', line: '#4c3829', muted: '#c1a68e', text: '#fff1df', accent: '#efaa6c' }
};

export let choice = { preset: 'violet', accent: '' };

const luminance = c => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function loadTheme() {
  for (const [id, p] of Object.entries(readJson(CUSTOM, {}) || {})) {
    if (id.startsWith('custom-') && p && Object.keys(PARTS).every(k => hex(p[k]))) presets[id] = p;
  }
  const saved = readJson(KEY, null);
  choice = saved && presets[saved.preset] ? { preset: saved.preset, accent: hex(saved.accent) ? saved.accent : '' } : { preset: 'violet', accent: '' };
  applyTheme();
}

export function applyTheme() {
  const palette = { ...presets[choice.preset] };
  if (hex(choice.accent)) palette.accent = choice.accent;
  const root = document.documentElement;
  for (const part of Object.keys(PARTS)) root.style.setProperty('--' + part, palette[part]);
  root.style.setProperty('--on-accent', luminance(palette.accent) > 0.2 ? '#14121c' : '#ffffff');
  root.style.colorScheme = luminance(palette.bg) > 0.4 ? 'light' : 'dark';
  root.classList.toggle('calm', isCalm());
  send('set-theme', { palette });
}

export function setTheme(next) {
  choice = { ...choice, ...next };
  localStorage.setItem(KEY, JSON.stringify(choice));
  applyTheme();
  backupSoon();
}

export function addTheme(name, colors) {
  if (!name.trim() || !Object.keys(PARTS).every(k => hex(colors[k]))) return false;
  const id = 'custom-' + Date.now();
  presets[id] = { ...Object.fromEntries(Object.keys(PARTS).map(k => [k, colors[k]])), name: name.trim().slice(0, 40) };
  const stored = readJson(CUSTOM, {}) || {};
  stored[id] = presets[id];
  localStorage.setItem(CUSTOM, JSON.stringify(stored));
  setTheme({ preset: id, accent: '' });
  return true;
}

// "Calm" turns off the slanted panels, textures and motion for slower machines.
export const isCalm = () => localStorage.getItem(LIGHT) === 'on';
export function setCalm(on) {
  localStorage.setItem(LIGHT, on ? 'on' : 'off');
  applyTheme();
}
