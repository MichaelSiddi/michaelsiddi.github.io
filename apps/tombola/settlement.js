// Look for a minimum-transfer settlement in cents. Expand payments from one debtor
// at a time: an optimal zero-sum group can always be settled internally this way.
export function settle(accounts, improved = () => {}) {
  const debts = [],
    credits = [];
  for (const p of accounts) {
    if (p.net < 0) debts.push({ name: p.name, left: -p.net });
    if (p.net > 0) credits.push({ name: p.name, left: p.net });
  }
  const total = (rows) => rows.reduce((s, p) => s + p.left, 0);
  if (total(debts) !== total(credits)) throw new Error('Unbalanced ledger');
  debts.sort((a, b) => b.left - a.left);
  credits.sort((a, b) => b.left - a.left);
  const path = [];
  let best;
  function search(i, creditorsLeft) {
    if (i === debts.length) {
      if (!best || path.length < best.length) {
        best = path.slice();
        improved(best);
      }
      return;
    }
    const lowerBound = path.length + Math.max(debts.length - i, creditorsLeft);
    if (best && lowerBound >= best.length) return;
    const d = debts[i],
      seen = new Set();
    for (const c of credits) {
      if (!c.left || seen.has(c.left)) continue;
      seen.add(c.left);
      const n = Math.min(d.left, c.left);
      path.push({ from: d.name, to: c.name, cents: n });
      d.left -= n;
      c.left -= n;
      search(d.left ? i : i + 1, creditorsLeft - (c.left === 0 ? 1 : 0));
      c.left += n;
      d.left += n;
      path.pop();
      if (best.length === lowerBound) break;
    }
  }
  search(0, credits.length);
  return best;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    const plan = settle(data, (transfers) => self.postMessage({ transfers, done: false }));
    self.postMessage({ transfers: plan, done: true });
  };
}
