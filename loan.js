/* ローン返済の元金・利息を計算する
   loan = { id, name, day(引落日), rows:[{from:'YYYY-MM'(この月の返済から), bal(その直前の残高), rate(年利%), pay(毎月の返済額)}],
            fixed:[{m:'YYYY-MM', pay, prin, int}] (予定表どおりの特別な回), known:'YYYY-MM'(予定表で確かめた最後の月) }
   利息 = 前月の残高 × 年利 ÷ 12（1円未満切り捨て）。滋賀銀行の予定表と1円単位で一致することを確認済み。
   calc:'daily' のローンは 利息 = 残高 × 年利 × 前回の引落日からの日数 ÷ 365（切り捨て）。
   引落日が土日・祝日なら翌営業日。楽天銀行の予定表と1円単位で一致することを確認済み。 */
(function (root) {
  const mIdx = m => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo - 1; };
  const mStr = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');

  // 銀行が休みの日（土日・4/29・年末年始。引落日が27日前後なら他の祝日には当たらない）
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function closed(d) {
    const w = d.getDay(), md = ymd(d).slice(5);
    return w === 0 || w === 6 || ['01-01', '01-02', '01-03', '04-29', '05-03', '05-04', '05-05', '12-31'].includes(md);
  }
  // m 月の実際の引落日
  function payDate(loan, m) {
    const [y, mo] = m.split('-').map(Number), last = new Date(y, mo, 0).getDate();
    const d = new Date(y, mo - 1, Math.min(+loan.day || 27, last));
    while (closed(d)) d.setDate(d.getDate() + 1);
    return d;
  }
  // 通帳の日付 → 何月分の返済か（27日の分が翌月1日に落ちることがある）
  function payMonth(loan, date) {
    const m = date.slice(0, 7);
    if (+(loan.day || 27) >= 20 && +date.slice(8, 10) <= 10) return mStr(mIdx(m) - 1);
    return m;
  }
  function interest(loan, r, bal, i) {
    if (loan.calc !== 'daily') return Math.floor(bal * (+r.rate) / 100 / 12);
    const days = Math.round((payDate(loan, mStr(i)) - payDate(loan, mStr(i - 1))) / 864e5);
    return Math.floor(bal * (+r.rate) / 100 * days / 365);
  }

  function schedule(loan, m) {
    const fx = (loan.fixed || []).find(f => f.m === m);
    const rows = [...(loan.rows || [])].filter(r => r.from && r.from <= m).sort((a, b) => a.from.localeCompare(b.from));
    if (fx) return { pay: fx.pay, prin: fx.prin, int: fx.int, bal: null, est: false };
    const r = rows[rows.length - 1];
    if (!r || !(r.pay > 0)) return null;
    let bal = +r.bal, out = null;
    for (let i = mIdx(r.from); i <= mIdx(m); i++) {
      if (bal <= 0) return null;
      const int = interest(loan, r, bal, i);
      const pay = Math.min(+r.pay, bal + int);
      const prin = pay - int;
      bal -= prin;
      out = { pay, prin, int, bal, est: !!loan.known && m > loan.known };
    }
    return out;
  }

  // 通帳の返済額に合うローンの組み合わせを探す（1本〜全部）
  function match(loans, amount, date) {
    const a = Math.abs(amount);
    const c = loans.map(l => ({ l, s: schedule(l, payMonth(l, date)) })).filter(x => x.s);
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
    let int = 0, est = false, ok = true;
    for (const id of ids) {
      const l = loans.find(x => x.id === id), s = l && schedule(l, payMonth(l, rec.date));
      if (!s) { ok = false; continue; }
      int += s.int; est = est || s.est;
    }
    if (!ok && !int) return null;
    const a = Math.abs(rec.amt);
    return { int: Math.min(int, a), prin: a - Math.min(int, a), est };
  }

  const api = { schedule, match, split, mIdx, mStr, payMonth, payDate };
  if (typeof module !== 'undefined') module.exports = api; else root.YKLoan = api;
})(this);
