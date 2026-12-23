/*
  The database as tools.js sees it, over a Supabase client that carries the member's own token: every table
  is RLS-locked to them and fills user_id from the token, so nothing here names a member. tests/mcp.test.js
  has an in-memory copy of the same six calls.

    select(table, { cols, eq, gte, lte, order: [column, ascending], limit })   → rows
    upsert(table, rows, onConflict) / insert(table, rows)                      → rows written
    update(table, eq, patch) / remove(table, eq)                               → rows changed
    rpc(name, args)                                                            → the function's answer
    fileUrl(bucket, path, seconds, download?) / removeFile(bucket, path)       → a signed link / nothing
    uploadUrl(bucket, path)                → a link that takes one PUT of that file, for 2 hours
    fileStart(bucket, path)                → the file's first bytes as text, or null when there is no such file
  The file calls reach the member's own private files (storage RLS: their folder only).
*/
export function supabaseDb(sb) {
  const run = async q => {
    const { data, error } = await q;
    if (error) throw new Error(`${error.code || ''} ${error.message || error}`.trim());
    return data;
  };
  const where = (q, { eq, gte, lte } = {}) => {
    for (const [k, v] of Object.entries(eq || {})) q = q.eq(k, v);
    for (const [k, v] of Object.entries(gte || {})) q = q.gte(k, v);
    for (const [k, v] of Object.entries(lte || {})) q = q.lte(k, v);
    return q;
  };
  return {
    // the server gives at most 1000 rows at a time
    async select(table, o = {}) {
      const max = o.limit || 10000;
      const out = [];
      for (let from = 0; from < max; from += 1000) {
        const to = Math.min(from + 999, max - 1);
        let q = where(sb.from(table).select(o.cols || '*'), o);
        if (o.order) q = q.order(o.order[0], { ascending: o.order[1] !== false });
        const data = await run(q.range(from, to));
        out.push(...data);
        if (data.length < to - from + 1) break;
      }
      return out;
    },
    upsert: (table, rows, onConflict) => run(sb.from(table).upsert(rows, { onConflict }).select()),
    insert: (table, rows) => run(sb.from(table).insert(rows).select()),
    update: (table, eq, patch) => run(where(sb.from(table).update(patch), { eq }).select()),
    remove: (table, eq) => run(where(sb.from(table).delete(), { eq }).select()),
    rpc: (name, args) => run(sb.rpc(name, args)),
    async fileUrl(bucket, path, seconds, download) {
      const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, seconds, download ? { download } : undefined);
      if (error) throw new Error(`storage ${error.message || error}`);
      return data.signedUrl;
    },
    async uploadUrl(bucket, path) {
      const { data, error } = await sb.storage.from(bucket).createSignedUploadUrl(path);
      if (error) throw new Error(`storage ${error.message || error}`);
      return data.signedUrl;
    },
    async fileStart(bucket, path) {
      const cut = path.lastIndexOf('/');
      const name = path.slice(cut + 1);
      const { data, error } = await sb.storage.from(bucket).list(path.slice(0, cut), { search: name });
      if (error) throw new Error(`storage ${error.message || error}`);
      if (!data.some(f => f.name === name)) return null;
      const { data: file, error: e2 } = await sb.storage.from(bucket).download(path);
      if (e2) throw new Error(`storage ${e2.message || e2}`);
      return file.slice(0, 1024).text();
    },
    async removeFile(bucket, path) {
      const { error } = await sb.storage.from(bucket).remove([path]);
      if (error) throw new Error(`storage ${error.message || error}`);
    },
  };
}
