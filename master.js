/* スプレッドシートの入居者マスターを読み込む
   ・セルをコピーして貼り付けた文字（タブ区切り）か、CSVファイルの中身を受け取る
   ・1列目に項目名が並ぶ「横向き」（1列＝1部屋）と、1行目に項目名が並ぶ「縦向き」の両方に対応 */
(function (root) {
  function grid(text) {
    text = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    if (text.includes('\t')) return text.split('\n').map(l => l.split('\t'));
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows;
  }
  const z2h = s => String(s ?? '').normalize('NFKC').trim();

  // 項目名 → 項目
  function label(s) {
    const t = z2h(s).replace(/\s/g, '');
    if (!t || /済/.test(t)) return '';
    if (/副|サブ|緊急|保証/.test(t) && /☎|電話|TEL|tel|連絡/.test(t)) return 'tel2';
    if (/☎|電話|TEL|tel|携帯|連絡先/.test(t)) return 'tel';
    if (/部屋|号室|室番|ROOM|room/.test(t)) return 'room';
    if (/家賃|賃料|月額/.test(t)) return 'rent';
    if (/備考|メモ|特記/.test(t)) return 'note';
    if (/入居日|入居/.test(t)) return 'moveIn';
    if (/生まれ|生年|誕生/.test(t)) return 'birth';
    if (/年齢/.test(t)) return 'age';
    if (/振込名義|名義/.test(t)) return 'kana';
    if (/氏名|名前|入居者|フリガナ|カナ/.test(t)) return 'name';
    if (/アパート|物件|建物|マンション/.test(t)) return 'bldg';
    if (/属性|区分/.test(t)) return 'attr';
    if (/期日|支払日/.test(t)) return 'due';
    return '';
  }

  // 項目名の並び → 部屋ごとの値（{項目: 値}）の配列
  function records(g) {
    g = g.filter(r => r.some(c => z2h(c)));
    const colLabels = g.map(r => label(r[0])), rowLabels = (g[0] || []).map(label);
    const nCol = colLabels.filter(Boolean).length, nRow = rowLabels.filter(Boolean).length;
    const out = [];
    if (nCol >= nRow && nCol >= 2) {
      // 横向き：1列目が項目名。電話の行の次の、項目名がない行はその人の名前
      const keys = [];
      for (let i = 0; i < g.length; i++) {
        let k = colLabels[i];
        if (!k && i > 0 && (keys[i - 1] === 'tel' || keys[i - 1] === 'tel2')) k = keys[i - 1] === 'tel' ? 'name' : 'name2';
        keys.push(k);
      }
      const w = Math.max(...g.map(r => r.length));
      for (let c = 1; c < w; c++) {
        const o = {};
        keys.forEach((k, i) => { const v = z2h(g[i][c]); if (k && v && o[k] == null) o[k] = v; });
        out.push(o);
      }
    } else if (nRow >= 2) {
      const keys = rowLabels;
      for (let i = 1; i < g.length; i++) {
        const o = {};
        keys.forEach((k, j) => { const v = z2h(g[i][j]); if (k && v && o[k] == null) o[k] = v; });
        out.push(o);
      }
    }
    return out.filter(o => o.room || o.name);
  }

  const num = s => +String(s || '').replace(/[^\d]/g, '') || 0;
  function ymd(s) {
    const m = z2h(s).match(/(\d{4})\s*[.\/\-年]\s*(\d{1,2})\s*[.\/\-月]\s*(\d{1,2})/);
    return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : '';
  }
  const kata = s => z2h(s).replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

  // 1部屋分 → アプリの入居者
  function toTenant(o, bldg) {
    const note = o.note || '';
    const t = {
      bldg: o.bldg || bldg || '', room: o.room || '', name: o.name || '', kana: /^[\u30a0-\u30ff\u3040-\u309fー\s・]+$/.test(o.name || '') ? kata(o.name).replace(/\s/g, '') : '',
      tel: /\d{3}/.test(o.tel || '') ? o.tel : '', tel2: /\d{3}/.test(o.tel2 || '') ? o.tel2 : '', name2: o.name2 || '', rent: num(o.rent), moveIn: ymd(o.moveIn), birth: num(o.birth) || '',
      attr: o.attr || '', note, due: 27, cycle: 1, mm: '', active: true
    };
    if (o.kana) t.kana = kata(o.kana).replace(/\s/g, '');
    if (!t.attr && /生活保護|生保/.test(note)) t.attr = '生活保護';
    const d = note.match(/(\d{1,2})\s*日/); if (d) t.due = Math.min(31, +d[1]);
    if (/月末|当月に|月内/.test(note) && !d) t.due = 0;
    if (o.due) { const dd = String(o.due); t.due = /末/.test(dd) ? 0 : Math.min(31, num(dd)); }
    const cy = note.match(/([2-9２-９二三六]|12)\s*(か|ヵ|ケ|ヶ|カ)?月分/);
    if (cy) { const n = { '二': 2, '三': 3, '六': 6 }[cy[1]] || +z2h(cy[1]); if (n > 1) t.cycle = n; }
    if (/翌月分|前家賃|前払/.test(note)) t.mm = 'next';
    else if (/当月分/.test(note)) t.mm = 'date';
    // 副の連絡先・入居日などは備考にまとめる（元の備考はそのまま先頭に）
    const extra = [];
    if (t.name2 || t.tel2) extra.push('副: ' + [t.name2, t.tel2].filter(Boolean).join(' '));
    if (t.moveIn) extra.push('入居 ' + t.moveIn.replace(/-/g, '/'));
    if (t.birth) extra.push(t.birth + '年生まれ');
    t.note = [note, ...extra].filter(Boolean).join('／');
    t.alias = t.name2 ? [kata(t.name2).replace(/\s/g, '')] : [];
    return t;
  }

  function parse(text, bldg) { return records(grid(text)).map(o => toTenant(o, bldg)); }
  const api = { parse, grid, records, toTenant, label };
  if (typeof module !== 'undefined') module.exports = api; else root.YKMaster = api;
})(this);
