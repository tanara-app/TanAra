import { head } from './kit.js';
const stub = r => { r.innerHTML = head('من', { back: false }); };
export const pages = Object.fromEntries(['me', 'goal', 'energy', 'info', 'settings', 'remind', 'hours', 'look', 'buddy', 'account', 'usage', 'feedback', 'reports', 'rewards', 'reward', 'land', 'motives', 'mag', 'article'].map(k => [k, stub]));
