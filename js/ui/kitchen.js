import { head } from './kit.js';
const stub = r => { r.innerHTML = head('آشپزخانه', { back: false }); };
export const pages = Object.fromEntries(['shop', 'recipes', 'recipe', 'bank', 'packs', 'newfoods'].map(k => [k, stub]));
