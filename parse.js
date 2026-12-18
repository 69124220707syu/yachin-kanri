/* 通帳アプリのスクリーンショット（OCR結果）を明細に分ける */
(function (root) {
  const VOICE = { カ:'ガ',キ:'ギ',ク:'グ',ケ:'ゲ',コ:'ゴ',サ:'ザ',シ:'ジ',ス:'ズ',セ:'ゼ',ソ:'ゾ',タ:'ダ',チ:'ヂ',ツ:'ヅ',テ:'デ',ト:'ド',ハ:'バ',ヒ:'ビ',フ:'ブ',ヘ:'ベ',ホ:'ボ',ウ:'ヴ' };
  const HALF = { ハ:'パ',ヒ:'ピ',フ:'プ',ヘ:'ペ',ホ:'ポ' };
  const OUT_WORDS = /返済|引落|引き落|定積|積立|手数料|カード|出金|支払|払出|振替出|税|保険|公共料金|電気|ガス|水道/;

  // 全角数字→半角、記号のゆれをそろえる
  const CIRC = '⓪①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
  function norm(s) {
    return String(s || '')
      .replace(/[⓪①-⑳]/g, c => String(CIRC.indexOf(c)))
      .replace(/(20\d\d)[\/7](1[0-2]|0?[1-9])[\/7]([0-3]?\d)(?!\d)/g, '$1/$2/$3')
      .replace(/(20\d\d\/\d{1,2}\/)7([0-3]\d)(?!\d)/g, '$1$2')   // 「10/708」→「10/08」
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248))
      .replace(/(\d)\s*[.,]\s*[.,]\s*(\d{3})(?!\d)/g, '$1,$2')   // 「52.,000」→「52,000」
      .replace(/[−－ー―‐]/g, m => m) // 後でマイナス判定に使う
      .replace(/，/g, ',').replace(/．/g, '.').replace(/／/g, '/').replace(/：/g, ':');
  }

  // OCRで分かれた文字をつなげ、濁点・半濁点を戻す
  function cleanName(s) {
    s = String(s || '').normalize('NFKC');
    s = s.replace(/^\s*[(（][^)）]{0,4}?[)）]?\s*(?=お|ご|カ|[ァ-ヶ]|振|$)/, '');   // 先頭の「入」「出」マーク
    s = s.replace(/^カ\s*[-ｰー‐]?\s*ド(?=\s|[ァ-ヶ])/, 'カード ').replace(/^カ\s*[-ｰー‐]\s+(?=[ァ-ヶ])/, 'カード ');
    s = s.replace(/(?<=[\u3040-\u30ff\u4e00-\u9fff）)])\s+(?=[\u3040-\u30ff\u4e00-\u9fff（(])/g, '');
    // 濁点（` “ " ゛ ﾞ）の後ろに誤認された ヘ が付くことがある
    s = s.replace(/([カキクケコサシスセソタチツテトハヒフヘホウ])\s*[`“”"'゛ﾞ\u3099]+\s*ヘ?/g, (m, c) => VOICE[c] || c);
    s = s.replace(/([ハヒフヘホ])\s*[°ﾟ゜\u309a]+/g, (m, c) => HALF[c] || c);
    s = s.replace(/力(?=\s*[)）])/g, 'カ').replace(/(?<=[ァ-ヶ])力|力(?=[ァ-ヶ])/g, 'カ');
    s = s.replace(/(?<=[\u3040-\u30ff\u4e00-\u9fff)）])\s+(?=[\u3040-\u30ff\u4e00-\u9fff(（])/g, '');
    s = s.replace(/\s*[.,・]\s*(?=[\u30a0-\u30ff\u4e00-\u9fff])/g, ' ');
    s = s.replace(/^\s*お\s*(?=振込|振替|引出|預入|返済)/, '');
    s = s.replace(/[`“”"'゛ﾞ]/g, '').replace(/\s+/g, '').replace(/^(振込|振替|入金|出金)(?=.)/, '$1 ').trim();
    return s;
  }

  // 照合用のキー：カタカナ・漢字・英数字だけ、濁点なし
  function key(s) {
    return cleanName(s).normalize('NFKC')
      .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
      .normalize('NFD').replace(/[\u3099\u309a]/g, '').normalize('NFC')
      .replace(/^(振込|振替|フリコミ|入金|出金)/, '')
      .replace(/(カブシキガイシヤ|カブシキガイシャ|株式会社|有限会社|ユウゲンガイシヤ|\(カ\)|カ\)|\(カ|\(ユ\)|ユ\))/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  }

  // 似ている度合い（短いほうが長いほうにどれだけ含まれるか）0〜1
  function similar(a, b) {
    a = key(a); b = key(b);
    if (!a || !b) return 0;
    if (a.includes(b) || b.includes(a)) return 1;
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      d[i][j] = a[i - 1] === b[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]);
    return d[m][n] / Math.min(m, n);
  }

  const DATE = /(?:(20\d\d|R\s?\d{1,2}|令和\s?\d{1,2})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})\s*日?/;
  const AMT = /([+＋\-−－ー▲△]?)\s*¥?\s*(\d{1,3}(?:[,.]\d{3})+|\d{2,9})\s*(円|ｴﾝ)?/;

  function toYear(y, today) {
    if (!y) return null;
    y = String(y).replace(/\s/g, '');
    const r = y.match(/^(?:R|令和)(\d+)/);
    return r ? 2018 + +r[1] : +y;
  }

  /*
   lines: [{t:テキスト, b:{x0,y0,x1,y1}, w:[{t,b}]}]  width: 画像の幅
   戻り値: [{date:'YYYY-MM-DD', name, amount(入金+/出金-), sure:符号が読めたか}]
  */
  function parseLines(lines, width, today) {
    today = today || new Date();
    const W = width || Math.max(1, ...lines.map(l => l.b ? l.b.x1 : 0));
    const out = [];
    let cur = null, before = '';   // before: 日付の行より前にある名前の行（滋賀銀行など）
    const push = () => { if (cur && cur.amount != null) out.push(cur); cur = null; };
    for (const l of lines) {
      // 右端の小さなアイコン（鉛筆など）を外す
      const words = (l.w && l.w.length ? l.w : [{ t: l.t, b: l.b || { x0: 0, x1: 0 } }])
        .filter(x => !(x.b && x.b.x0 > W * 0.86 && norm(x.t).replace(/[\s円]/g, '').length <= 2 && !/\d{2,}/.test(x.t)));
      let text = norm(words.map(x => x.t).join(' ')).trim();
      if (!text) continue;
      if (/残高|時点|現在|合計|口座番号|店番号/.test(text)) {
        if (/残高/.test(text) && cur && cur.amount == null) { /* 残高だけの行は無視 */ }
        continue;
      }
      const dm = text.match(DATE);
      const looksDate = dm && (dm[1] || /[\/.\-]/.test(dm[0])) && +dm[2] >= 1 && +dm[2] <= 12 && +dm[3] >= 1 && +dm[3] <= 31;
      if (looksDate && dm.index < 6) {
        push();
        let y = toYear(dm[1]);
        if (!y) { y = today.getFullYear(); if (+dm[2] > today.getMonth() + 1 + 0) y--; }
        const date = y + '-' + String(dm[2]).padStart(2, '0') + '-' + String(dm[3]).padStart(2, '0');
        let rest = text.slice(dm.index + dm[0].length).trim();
        cur = { date, name: '', amount: null, sure: false };
        // 同じ行に金額があるレイアウト
        const am = rest.match(new RegExp(AMT.source + '(?!.*\\d{3})'));
        // 「2026/08/07 841」のように日付の後ろが数字だけなら、3桁以下でも金額（利息など）
        if (am && (/[,.]\d{3}|円/.test(am[0]) || /^[+\-−－▲△]?\s*¥?\s*\d{1,9}\s*円?$/.test(rest))) {
          setAmt(cur, am, rest);
          rest = rest.slice(0, am.index).trim();
        }
        cur.name = cleanName(rest);
        // 日付の行に金額まであって名前がない → 名前は1つ上の行
        if (!cur.name && cur.amount != null && before) {
          cur.name = cleanName(before);
          const mk = before.match(/^\s*[(（]\s*([入出])/);
          if (!cur.sure && mk) { cur.amount = mk[1] === '出' ? -Math.abs(cur.amount) : Math.abs(cur.amount); cur.sure = true; }
        }
        before = '';
        continue;
      }
      if (!cur || cur.amount != null) { if (!text.match(AMT) || /[ァ-ヶ]{2}/.test(text)) before = text; if (!cur) continue; }
      const am = text.match(AMT);
      if (cur.amount == null && am && (/[,.]\d{3}/.test(am[2]) || am[3] || am[1])) {
        setAmt(cur, am, text);
        const before = text.slice(0, am.index).trim();
        if (before && !/^[+\-]/.test(before)) cur.name = cleanName((cur.name + ' ' + before).trim());
      } else if (cur.amount == null && !am) {
        cur.name = cleanName((cur.name + ' ' + text).trim());
      }
    }
    push();
    for (const r of out) if (!r.sure) r.amount = OUT_WORDS.test(r.name) ? -Math.abs(r.amount) : Math.abs(r.amount);
    return out;
  }

  function setAmt(cur, am, ctx) {
    const v = +am[2].replace(/[,.]/g, '');
    const sign = am[1];
    if (/[+＋]/.test(sign)) { cur.amount = v; cur.sure = true; }
    else if (/[\-−－ー▲△]/.test(sign)) { cur.amount = -v; cur.sure = true; }
    else if (/出金|お引出|お支払|引落/.test(ctx)) { cur.amount = -v; cur.sure = true; }
    else if (/入金|お預入/.test(ctx)) { cur.amount = v; cur.sure = true; }
    else cur.amount = v;
  }

  // 「12月15日 フジカンザイ 18万3725円」のような文を1件にする
  const KN = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  function jnum(s) {
    s = norm(s).replace(/[,、]/g, '');
    let total = 0, sect = 0, cur = null;
    for (const ch of s) {
      if (/\d/.test(ch)) cur = (cur ?? 0) * 10 + +ch;
      else if (ch in KN) cur = (cur ?? 0) * 10 + KN[ch];
      else if (ch === '十' || ch === '百' || ch === '千') { sect += (cur ?? 1) * ({ '十': 10, '百': 100, '千': 1000 }[ch]); cur = null; }
      else if (ch === '万') { total += (sect + (cur ?? 0) || 1) * 10000; sect = 0; cur = null; }
    }
    return total + sect + (cur ?? 0);
  }
  function parseSpoken(t, today) {
    today = today || new Date();
    let s = norm(t).trim();
    let date = null;
    const dm = s.match(/(?:(20\d\d)\s*[年\/]\s*)?([0-9一二三四五六七八九十]{1,3})\s*[月\/]\s*([0-9一二三四五六七八九十]{1,3})\s*日?/);
    if (dm) {
      const mo = jnum(dm[2]), d = jnum(dm[3]);
      let y = dm[1] ? +dm[1] : today.getFullYear();
      if (!dm[1] && mo > today.getMonth() + 1) y--;
      date = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      s = s.replace(dm[0], ' ');
    } else if (/きょう|今日/.test(s)) { s = s.replace(/きょう|今日/, ' '); }
    let amount = 0;
    const am = s.match(/([0-9０-９,，〇零一二三四五六七八九十百千万]+)\s*円/);
    if (am) { amount = jnum(am[1]); s = s.replace(am[0], ' '); }
    let dir = 0;
    if (/出金|支払|払い|返済|引き?落/.test(s)) dir = -1;
    if (/入金|振込|振り込み|受取|受け取/.test(s)) dir = dir || 1;
    s = s.replace(/(の|を|が|で|は|から|に)?\s*(入金|出金|支払い?|振り込み|振込|受け取り)\s*(あり|です)?/g, ' ');
    const name = s.replace(/(さん|様|さま)?(から|より)/g, '').replace(/(さん|様|さま)(?=\s|$)/g, '').replace(/\s+/g, ' ').replace(/^[、,\s]+|[、,\s。]+$/g, '').trim();
    return { date, name, amount, dir };
  }

  const api = { parseLines, cleanName, key, similar, parseSpoken, jnum, OUT_WORDS };
  if (typeof module !== 'undefined') module.exports = api; else root.YKParse = api;
})(this);
