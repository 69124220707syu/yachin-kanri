/* ローン返済の元金・利息を計算する
   loan = { id, name, day(引落日), rows:[{from:'YYYY-MM'(この月の返済から), bal(その直前の残高), rate(年利%), pay(毎月の返済額)}],
            fixed:[{m:'YYYY-MM', pay, prin, int}] (予定表どおりの特別な回), known:'YYYY-MM'(予定表で確かめた最後の月) }
   利息 = 前月の残高 × 年利 ÷ 12（1円未満切り捨て）。滋賀銀行の予定表と1円単位で一致することを確認済み。 */
(function (root) {
  const mIdx = m => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo - 1; };
  const mStr = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');

  function schedule(loan, m) {
    const fx = (loan.fixed || []).find(f => f.m === m);
    const rows = [...(loan.rows || [])].filter(r => r.from && r.from <= m).sort((a, b) => a.from.localeCompare(b.from));
    if (fx) return { pay: fx.pay, prin: fx.prin, int: fx.int, bal: null, est: false };
    const r = rows[rows.length - 1];
    if (!r || !(r.pay > 0)) return null;
    let bal = +r.bal, out = null;
    for (let i = mIdx(r.from); i <= mIdx(m); i++) {
      if (bal <= 0) return null;
      const int = Math.floor(bal * (+r.rate) / 100 / 12);
      const pay = Math.min(+r.pay, bal + int);
      const prin = pay - int;
      bal -= prin;
      out = { pay, prin, int, bal, est: !!loan.known && m > loan.known };
    }
    return out;
  }

  // 通帳の返済額に合うローンの組み合わせを探す（1本〜全部）
  function match(loans, amount, date) {
    const m = date.slice(0, 7), a = Math.abs(amount);
    const c = loans.map(l => ({ l, s: schedule(l, m) })).filter(x => x.s);
    const n = c.length;
    let best = null;
    for (let mask = 1; mask < (1 << n) && n <= 8; mask++) {
      let sum = 0, ids = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) { sum += c[i].s.pay; ids.push(c[i].l.id); }
      if (sum === a && (!best || ids.length < best.length)) best = ids;
    }
    return best || [];
  }

  // 返済1件を元金と利息に分ける
  function split(loans, rec) {
    const ids = rec.loans || [];
    if (!ids.length) return null;
    const m = rec.date.slice(0, 7);
    let int = 0, est = false, ok = true;
    for (const id of ids) {
      const l = loans.find(x => x.id === id), s = l && schedule(l, m);
      if (!s) { ok = false; continue; }
      int += s.int; est = est || s.est;
    }
    if (!ok && !int) return null;
    const a = Math.abs(rec.amt);
    return { int: Math.min(int, a), prin: a - Math.min(int, a), est };
  }

  const api = { schedule, match, split, mIdx, mStr };
  if (typeof module !== 'undefined') module.exports = api; else root.YKLoan = api;
})(this);
