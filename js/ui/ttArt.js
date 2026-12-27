/*
  The picture of «تنگاتنگ» on its page in «جوایز»: blocks that found their places, two of them with eyes. Silver, with the light of the
  colour they use (the redesign of 2026-12; the rocket and nebula of 2026-11-18 went with the old look, tag old-design).
*/
const CELLS = [[40, 62, 0], [72, 62, 1], [72, 30, 1], [104, 62, 0], [104, 94, 2], [136, 94, 2], [136, 62, 2], [168, 62, 0]];
const INK = ['#aeb5bd', 'var(--glow1)', '#5e666f'];
const EYES = '<circle cx="10" cy="13" r="2" fill="#101114"/><circle cx="19" cy="13" r="2" fill="#101114"/>';

export const ttArt = () => `<svg viewBox="0 0 220 130" width="220" height="130" aria-hidden="true">${CELLS.map(([x, y, c]) => `<g transform="translate(${x - 14} ${y - 14})"><rect width="29" height="29" rx="8" fill="${INK[c]}"/><rect x="1" y="1" width="27" height="27" rx="7" fill="none" stroke="#fff" stroke-opacity=".28"/>${c === 1 || x === 168 ? EYES : ''}</g>`).join('')}</svg>`;
