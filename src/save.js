const KEY = 'flight-frenzy-1';
export const save = { best: 0, cash: 0, own: [0], plane: 0, max: 1, sound: 0, flip: false, free: false, roll: 0, easy: false, bestEasy: 0, rules: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* private mode: play without saving */ }
export function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } }

// Best scores only mean something under the scoring they were set with. Raise RULES when scoring changes
// enough to make old ones unbeatable: they are cleared once, money, planes and settings stay.
const RULES = 2;
if (save.rules !== RULES) { save.best = save.bestEasy = 0; save.rules = RULES; store(); }
