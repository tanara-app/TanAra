import { head } from './kit.js';
const stub = r => { r.innerHTML = head('بدن', { back: false }); };
export const pages = Object.fromEntries(['body', 'meds', 'medreport', 'labs', 'lab', 'labfiles', 'history'].map(k => [k, stub]));
