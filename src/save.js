const KEY = 'flight-frenzy-1';
export const save = { best: 0, cash: 0, own: [0], plane: 0, max: 1, sound: 0, flip: false, free: false, roll: 0, easy: false, bestEasy: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* private mode: play without saving */ }
export function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } }
