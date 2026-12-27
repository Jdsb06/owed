const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
export function isoDate(s) {
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  m = s.match(/^(\d{1,2})[-\/ ]([A-Za-z]{3}|\d{1,2})[-\/ ](\d{2}|\d{4})$/); // day first, as Indian banks print it
  if (!m) return null;
  const mon = /\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].toLowerCase()) + 1;
  if (mon < 1 || mon > 12) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}
const cells = (line, sep) => {
  const out = []; let cur = '', q = false;
  for (const c of line) {
    if (c === '"') q = !q; else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out.map((x) => x.trim());
};
const money = (s) => { const n = Number(String(s || '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };

export function parseStatement(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim());
  const head = lines.findIndex((l) => /date/i.test(l) && /(debit|withdraw)/i.test(l));
  if (head < 0) throw new Error('No header row found. It needs columns for date, description, debit and credit.');
  const sep = lines[head].includes('\t') ? '\t' : ',';
  const h = cells(lines[head], sep).map((x) => x.toLowerCase());
  const col = (re) => h.findIndex((x) => re.test(x));
  const d = col(/date/), t = col(/narration|description|particulars|details|remarks/), dr = col(/debit|withdraw/), cr = col(/credit|deposit/);
  if (d < 0 || t < 0 || dr < 0 || cr < 0) throw new Error('The header needs date, description, debit and credit columns.');
  const rows = [];
  for (const l of lines.slice(head + 1)) {
    const c = cells(l, sep), date = isoDate(c[d]);
    if (date) rows.push({ row: rows.length + 1, date, text: c[t] || '', debit: money(c[dr]), credit: money(c[cr]) });
  }
  if (!rows.length) throw new Error('No transactions found under the header.');
  return rows;
}
/** Hide long numbers (account, phone, reference) before anything leaves the browser. */
export const mask = (s) => s.replace(/\d{8,}/g, (n) => '••' + n.slice(-4));
