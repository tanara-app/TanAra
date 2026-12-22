// The fixed articles of «مجله» (js/data/articles.js): complete, and safe to show as they are.
import { suite, test, eq, ok } from './harness.js';
import { ARTICLES, CATS, EVIDENCE, SET } from '../js/data/articles.js';

suite('articles', () => {
  test('every article is complete', () => {
    ok(ARTICLES.length >= 10);
    eq(new Set(ARTICLES.map(a => a.id)).size, ARTICLES.length);
    for (const a of ARTICLES) {
      ok(/^[a-z0-9-]+$/.test(a.id), a.id);
      ok(CATS[a.category] && EVIDENCE[a.evidence], a.id);
      ok(/^\d{4}-\d{2}-\d{2}$/.test(a.added) && a.added <= SET, a.id);
      ok(a.title && a.summary && a.try_this && a.minutes > 0, a.id);
      eq(a.key_points.length, 3);
      ok(a.body.length > 1500 && a.body.includes('## چه چیزی هنوز روشن نیست؟'), a.id);
      ok(/پزشک/.test(a.body), a.id);
      eq((a.body.match(/\*\*/g) || []).length % 2, 0);
    }
  });
  test('every source is a paper or a guideline on PubMed or NCBI', () => {
    for (const a of ARTICLES) {
      ok(a.sources.length >= 2, a.id);
      for (const s of a.sources) ok(s.title && s.publisher && /^https:\/\/(pubmed|pmc|www)\.ncbi\.nlm\.nih\.gov\//.test(s.url), s.url);
    }
  });
});
