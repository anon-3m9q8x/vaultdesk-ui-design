/* VaultDesk デモ — ツール・設定（生成・診断・設定・バックアップ／キー管理・インポート・エクスポート・操作履歴） */
(function () {
  'use strict';
  const VD = window.VD;
  const esc = VD.esc;

  /* ---------- 共通部品 ---------- */
  const head = (title, note, crumb) => `
    <div class="page-head" style="flex-shrink:0">
      <div>${crumb ? `<div class="crumbs"><a href="#" data-act="t-go" data-name="settings">設定</a> / ${esc(crumb)}</div>` : ''}<h1 class="page-title">${esc(title)}</h1></div>
      ${note ? `<div class="sub">${esc(note)}</div>` : ''}
    </div>`;
  const headNum = (num, unit, note, crumb) => `
    <div class="page-head" style="flex-shrink:0">
      <div>${crumb ? `<div class="crumbs"><a href="#" data-act="t-go" data-name="settings">設定</a> / ${esc(crumb)}</div>` : ''}
      <div class="left"><span class="big-num">${esc(num)}</span><span style="padding-bottom:6px">${esc(unit)}</span></div></div>
      ${note ? `<div class="sub">${esc(note)}</div>` : ''}
    </div>`;
  const SUBNAV = [['settings', '一般'], ['backup', 'バックアップ／キー管理'], ['import', 'インポート'], ['export', 'エクスポート'], ['audit', '操作履歴']];
  const subnav = (cur) => `<nav aria-label="設定の項目" style="flex:0 0 200px;display:flex;flex-direction:column;gap:2px">${SUBNAV.map(([n, l]) => {
    const on = n === cur;
    return `<button type="button" data-act="t-go" data-name="${n}"${on ? ' aria-current="page"' : ''} style="display:flex;align-items:center;min-height:40px;padding:0 12px;border:0;border-left:3px solid ${on ? 'var(--brass)' : 'transparent'};border-radius:0 4px 4px 0;background:${on ? 'var(--surface)' : 'transparent'};font-weight:${on ? 600 : 400};text-align:left;cursor:pointer">${esc(l)}</button>`;
  }).join('')}</nav>`;
  const withSubnav = (cur, inner) => `<div class="page-body" style="flex-shrink:0"><div style="display:flex;gap:40px;flex-wrap:wrap;align-items:flex-start">${subnav(cur)}<div style="flex:1 1 520px;min-width:0">${inner}</div></div></div>`;
  const meter = (level) => {
    const cls = level <= 1 ? ' bad' : level >= 3 ? ' good' : '';
    return `<div class="meter${cls}" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<span class="${i <= level ? 'on' : ''}"></span>`).join('')}</div>`;
  };
  const levelOf = (bits) => (bits < 28 ? 0 : bits < 45 ? 1 : bits < 65 ? 2 : bits < 90 ? 3 : 4);
  const LEVEL_LABEL = ['非常に弱い', '弱い', '普通', '強い', '非常に強い'];
  const okMark = (t) => `<span class="okc">${VD.icon('check')} ${esc(t)}</span>`;
  const warnMark = (t) => `<span class="warn">${VD.icon('alert')} ${esc(t)}</span>`;
  const subMark = (t) => `<span class="sub">– ${esc(t)}</span>`;

  /* 確認モーダル */
  function confirmBox({ title, lines, ok, danger }) {
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      VD.modal.open({
        label: title, danger,
        html: `<h2>${esc(title)}</h2>${(lines || []).map((l) => `<p style="margin:10px 0">${esc(l)}</p>`).join('')}
          <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button>
          <button type="button" class="btn ${danger ? 'btn-danger-fill' : 'btn-primary'}" data-act="t-confirm-ok">${esc(ok || '続ける')}</button></div>`,
        onClose: () => fin(false),
      });
      VD.actions['t-confirm-ok'] = () => { VD.modal.close(true); fin(true); };
    });
  }

  /* 新しい復旧キーの表示（保管確認が必須） */
  function showRecoveryKey(rk, reason) {
    VD.modal.open({
      label: '新しい復旧キー', persistent: true, wide: true,
      html: `<h2>新しい復旧キー</h2><p class="sub" style="margin:4px 0 14px">${esc(reason)}。以前の復旧キーは使えなくなりました。</p>
        <div class="code" aria-label="復旧キー">${esc(rk)}</div>
        <p class="warn" style="margin:12px 0">${VD.icon('alert')} この画面を閉じると再表示できません。オフラインの安全な場所に保管してください。</p>
        <label class="check"><input type="checkbox" id="t-rk-ack" data-on-change="t-rk-ack">オフラインの安全な場所に保管した</label>
        <div class="modal-actions"><button type="button" class="btn btn-primary" id="t-rk-close" data-act="t-rk-close" disabled>閉じる</button></div>`,
    });
  }
  VD.inputs['t-rk-ack'] = (el) => { const b = document.getElementById('t-rk-close'); if (b) b.disabled = !el.checked; };
  VD.actions['t-rk-close'] = (el) => { if (!el.disabled) { VD.modal.close(true); VD.render(); } };
  VD.actions['t-go'] = (el) => VD.go({ name: el.dataset.name });

  /* ロック時に平文を含む作業状態を消す */
  const origLock = VD.lock;
  VD.lock = function (reason) {
    VD.session.imp = null; VD.session.exp = null;
    if (VD.session.gen) VD.session.gen.value = null;
    return origLock.call(this, reason);
  };

  /* ========== 1. パスワード生成 ========== */
  const genDefaults = () => ({ mode: 'chars', length: 24, upper: true, lower: true, digits: true, symbols: true, excludeSimilar: false, exclude: '', words: 6, sep: '-', value: null, error: null });
  function genPoolSize(g) {
    const ex = new Set((g.exclude || '') + (g.excludeSimilar ? VD.gen.similar : ''));
    const s = new Set();
    ['upper', 'lower', 'digits', 'symbols'].filter((k) => g[k]).forEach((k) => [...VD.gen.sets[k]].forEach((c) => { if (!ex.has(c)) s.add(c); }));
    return s.size;
  }
  function genBits(g) {
    if (g.mode === 'phrase') return g.words * Math.log2(VD.wordlist.length);
    const p = genPoolSize(g); return p > 1 ? g.length * Math.log2(p) : 0;
  }
  function generate() {
    const g = VD.session.gen;
    try {
      g.value = g.mode === 'phrase' ? VD.gen.passphrase(g.words, g.sep) : VD.gen.chars(g);
      g.error = null;
    } catch (e) { g.value = null; g.error = e.message; }
  }
  function genResultHtml() {
    const g = VD.session.gen;
    const bits = Math.round(genBits(g));
    const lv = levelOf(bits);
    const explain = g.mode === 'phrase'
      ? `辞書${VD.wordlist.length}語から独立に選択：1語あたり約${Math.log2(VD.wordlist.length).toFixed(1)}ビット × ${g.words}語`
      : `使用する文字${genPoolSize(g)}種類 × ${g.length}文字`;
    return g.error
      ? `<p class="err warn" role="alert">${VD.icon('alert')} ${esc(g.error)}</p><div class="code sub">生成できません</div>`
      : `<div class="code" id="t-gen-value" aria-live="polite">${esc(g.value)}</div>
         <div style="margin-top:12px">${meter(lv)}</div>
         <p style="margin:8px 0 0"><strong>強度：${LEVEL_LABEL[lv]}</strong>（約${bits}ビット）</p>
         <p class="sub" style="margin:2px 0 0">${esc(explain)}</p>`;
  }
  function updateGen() {
    generate();
    const out = document.getElementById('t-gen-result'); if (out) out.innerHTML = genResultHtml();
    const g = VD.session.gen;
    const n = document.getElementById('t-gen-num'); if (n) n.textContent = g.mode === 'phrase' ? g.words : g.length;
    const c = document.getElementById('t-gen-copy'); if (c) c.disabled = !!g.error;
  }
  VD.views.generator = () => {
    if (!VD.session.gen) VD.session.gen = genDefaults();
    const g = VD.session.gen;
    if (!g.value && !g.error) generate();
    const chk = (k, l) => `<label class="check"><input type="checkbox" id="t-gen-${k}" data-on-change="t-gen-opt" data-k="${k}"${g[k] ? ' checked' : ''}>${esc(l)}</label>`;
    const form = g.mode === 'phrase' ? `
        <div class="field"><span class="label" id="t-gen-len-l">語数</span>
          <div style="display:flex;align-items:flex-end;gap:10px"><span class="unit-num" id="t-gen-num" style="font-size:96px">${g.words}</span><span style="padding-bottom:8px">語（4〜12）</span></div>
          <input type="range" id="t-gen-len" min="4" max="12" value="${g.words}" data-on-input="t-gen-len" aria-labelledby="t-gen-len-l"></div>
        <div class="field"><label for="t-gen-sep">区切り文字</label>
          <select class="input" id="t-gen-sep" data-on-change="t-gen-sep">${[['-', 'ハイフン（-）'], ['_', '下線（_）'], ['.', 'ピリオド（.）'], [' ', '空白']].map(([v, l]) => `<option value="${esc(v)}"${g.sep === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`
      : `
        <div class="field"><span class="label" id="t-gen-len-l">長さ</span>
          <div style="display:flex;align-items:flex-end;gap:10px"><span class="unit-num" id="t-gen-num" style="font-size:96px">${g.length}</span><span style="padding-bottom:8px">文字（12〜128）</span></div>
          <input type="range" id="t-gen-len" min="12" max="128" value="${g.length}" data-on-input="t-gen-len" aria-labelledby="t-gen-len-l"></div>
        <fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="label" style="margin-bottom:6px">使う文字</legend>
          ${chk('upper', '大文字（A–Z）')}${chk('lower', '小文字（a–z）')}${chk('digits', '数字（0–9）')}${chk('symbols', '記号（!#$% など）')}${chk('excludeSimilar', '似ている文字を除外（I l 1 O 0 など）')}</fieldset>
        <div class="field"><label for="t-gen-exclude">除外する文字</label><input class="input" id="t-gen-exclude" data-on-input="t-gen-excl" value="${esc(g.exclude)}" autocomplete="off" spellcheck="false"></div>`;
    return {
      head: head('パスワード生成', '生成履歴は保存しません'),
      body: `<div class="page-body" style="flex-shrink:0"><div class="cols">
        <div>
          <div class="seg" role="radiogroup" aria-label="生成方式" style="margin-bottom:20px">
            <button type="button" role="radio" aria-checked="${g.mode === 'chars'}" data-act="t-gen-mode" data-mode="chars">文字条件</button>
            <button type="button" role="radio" aria-checked="${g.mode === 'phrase'}" data-act="t-gen-mode" data-mode="phrase">パスフレーズ</button></div>
          ${form}
        </div>
        <div>
          <h2 class="sec">生成結果</h2>
          <div id="t-gen-result">${genResultHtml()}</div>
          <div class="btns" style="margin-top:16px"><button type="button" class="btn" data-act="t-gen-regen">${VD.icon('refresh')}再生成</button>
            <button type="button" class="btn btn-primary" id="t-gen-copy" data-act="t-gen-copy"${g.error ? ' disabled' : ''}>${VD.icon('copy')}コピー</button></div>
          <ul class="sub" style="margin:20px 0 0;padding-left:18px">
            <li>生成履歴は保存しません</li>
            <li>OSの暗号論的乱数（crypto.getRandomValues）を偏りなく使います</li>
            <li>コピーした値は${VD.data.settings.clipboardSec}秒後にクリップボードから消去します</li></ul>
        </div></div></div>`,
      detail: null,
    };
  };
  VD.actions['t-gen-mode'] = (el) => { const g = VD.session.gen; if (g.mode === el.dataset.mode) return; g.mode = el.dataset.mode; generate(); VD.render(); };
  VD.actions['t-gen-regen'] = () => updateGen();
  VD.actions['t-gen-copy'] = () => { const g = VD.session.gen; if (g && g.value) VD.clipboard.copy(g.value, '生成した値をコピーしました'); };
  VD.inputs['t-gen-len'] = (el) => { const g = VD.session.gen; if (g.mode === 'phrase') g.words = +el.value; else g.length = +el.value; updateGen(); };
  VD.inputs['t-gen-opt'] = (el) => { VD.session.gen[el.dataset.k] = el.checked; updateGen(); };
  VD.inputs['t-gen-excl'] = (el) => { VD.session.gen.exclude = el.value.slice(0, 200); updateGen(); };
  VD.inputs['t-gen-sep'] = (el) => { VD.session.gen.sep = el.value; updateGen(); };

  /* ========== 2. 診断 ========== */
  function isExpired(item) {
    const now = new Date();
    if (item.type === 'api' && item.fields.expiresAt) { const d = new Date(item.fields.expiresAt + 'T23:59:59'); return !isNaN(d) && d < now; }
    if (item.type === 'card' && item.fields.expiry) {
      const m = /^(\d{1,2})\s*\/\s*(\d{2,4})$/.exec(item.fields.expiry.trim()); if (!m) return false;
      const y = m[2].length === 2 ? 2000 + +m[2] : +m[2];
      return new Date(y, +m[1], 1) <= now; // 有効期限月の翌月1日を過ぎたら期限切れ
    }
    return false;
  }
  function diagnose() {
    const items = VD.data.items;
    const sec = new Map();
    items.forEach((it) => { const s = VD.primarySecret(it); if (s) { if (!sec.has(s)) sec.set(s, []); sec.get(s).push(it); } });
    const reused = new Set(); sec.forEach((arr) => { if (arr.length >= 2) arr.forEach((it) => reused.add(it)); });
    const withSecret = (fn) => items.filter((it) => { const s = VD.primarySecret(it); return s && fn(s, it); });
    const v = VD.vault;
    const backupOk = v.media && v.lastBackupAt && !v.backupPending;
    return [
      { key: 'weak', label: '弱いパスワード', items: withSecret((s) => VD.strength(s).level <= 1), why: (it) => VD.strength(VD.primarySecret(it)).label },
      { key: 'reused', label: '使い回し', items: items.filter((it) => reused.has(it)), why: (it) => `同じ値が${sec.get(VD.primarySecret(it)).length}件` },
      { key: 'common', label: '推測しやすい', items: withSecret((s) => VD.isCommon(s)), why: () => 'よく使われる値に近い' },
      { key: 'seq', label: '連続・繰り返し文字', items: withSecret((s) => VD.hasSequence(s)), why: () => '3文字以上の連続・繰り返し' },
      { key: 'expired', label: '有効期限切れ', items: items.filter(isExpired), why: (it) => (it.type === 'card' ? `有効期限 ${it.fields.expiry}` : `有効期限 ${it.fields.expiresAt}`) },
      { key: 'history', label: '変更履歴あり', info: true, items: items.filter((it) => it.history && it.history.length), why: (it) => `旧い値 ${it.history.length}件` },
      { key: 'backup', label: 'バックアップ状況', backup: true, count: backupOk ? 0 : 1,
        status: backupOk ? `最終成功 ${VD.fmtDate(v.lastBackupAt)}` : !v.media ? `外付け媒体が未接続（最終成功：${v.lastBackupAt ? VD.fmtDate(v.lastBackupAt) : 'なし'}）` : '未実施の変更があります' },
    ];
  }
  VD.views.diagnostics = () => {
    const rows = diagnose();
    const problems = rows.filter((r) => !r.info && (r.backup ? r.count : r.items.length)).length;
    const open = VD.session.diagOpen;
    const body = rows.map((r, i) => {
      const n = r.backup ? r.count : r.items.length;
      const state = r.backup ? (n ? warnMark('要対応') : okMark('問題なし')) : r.info ? (n ? subMark('確認') : okMark('なし')) : n ? warnMark('要対応') : okMark('問題なし');
      const isOpen = open === r.key;
      const list = r.backup
        ? `<p style="margin:0">${esc(r.status)}</p><p style="margin:8px 0 0"><button type="button" class="btn btn-sm" data-act="t-go" data-name="backup">バックアップを開く</button></p>`
        : n ? `<ul style="list-style:none;margin:0;padding:0">${r.items.map((it) => `<li style="display:flex;align-items:center;gap:12px;min-height:48px;border-bottom:1px solid var(--line)">
            <span class="tag">${VD.itemNo(it)}</span><button type="button" class="btn-link" data-act="t-diag-item" data-id="${esc(it.id)}">${esc(it.title)}</button>
            <span class="sub">${esc(VD.typeLabel(it.type))}</span><span class="sub" style="margin-left:auto">${esc(r.why(it))}</span></li>`).join('')}</ul>`
          : '<p class="sub" style="margin:0">該当する項目はありません。</p>';
      return `<tr>
          <td><span class="tag">${VD.pad2(i + 1)}</span></td>
          <td class="name"><button type="button" data-act="t-diag-toggle" data-k="${r.key}" aria-expanded="${isOpen}" aria-controls="t-diag-${r.key}">${esc(r.label)} ${VD.icon(isOpen ? 'down' : 'right')}</button></td>
          <td><span class="unit-num">${n}</span> <span class="sub">件</span></td>
          <td>${state}</td></tr>
        ${isOpen ? `<tr id="t-diag-${r.key}"><td></td><td colspan="3" style="height:auto;padding:12px 32px 16px 8px">${list}</td></tr>` : ''}`;
    }).join('');
    return {
      head: headNum(problems, '件 / 要対応の診断項目', '保管庫内のデータだけで判定します'),
      body: `<div class="page-body" style="flex-shrink:0;padding-left:0;padding-right:0">
        <div class="scroll-x" style="position:relative"><table class="ledger"><caption class="sr-only">診断結果</caption>
          <thead><tr><th scope="col" style="width:76px">番号</th><th scope="col">項目</th><th scope="col">件数</th><th scope="col">状態</th></tr></thead>
          <tbody>${body}</tbody></table></div>
        <div style="padding:20px 32px 0" class="stack">
          <p class="notice" style="margin:0">漏洩確認APIは使用しません。実際の流出をリアルタイムに判定することはできません。</p>
          <p class="sub" style="margin:0">パスワードの経過日数だけでは危険と判定しません。秘密値そのものはこの画面に表示しません。</p></div></div>`,
      detail: null,
    };
  };
  VD.actions['t-diag-toggle'] = (el) => { VD.session.diagOpen = VD.session.diagOpen === el.dataset.k ? null : el.dataset.k; VD.render(); };
  VD.actions['t-diag-item'] = (el) => { VD.go({ name: 'list', section: 'all' }); VD.select(el.dataset.id); };

  /* ========== 3. 設定（一般） ========== */
  const SEC_OPTS = (vals, cur, unit) => vals.map((v) => `<option value="${v}"${+cur === v ? ' selected' : ''}>${v}${unit}</option>`).join('');
  VD.views.settings = () => {
    const s = VD.data.settings, theme = VD.vault.theme || 'light';
    const row = (id, label, desc, ctrl) => `<div class="setting"><div><span class="label" id="${id}-l">${esc(label)}</span><span class="sub">${esc(desc)}</span></div><div style="display:flex;align-items:center;gap:12px">${ctrl}</div></div>`;
    const inner = `
      ${row('t-s-theme', 'テーマ', 'ライト・ダーク、またはOSの設定に合わせます', `<div class="seg" role="radiogroup" aria-labelledby="t-s-theme-l">${[['light', 'ライト'], ['dark', 'ダーク'], ['os', 'OSに合わせる']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${theme === v}" data-act="t-set-theme" data-v="${v}">${l}</button>`).join('')}</div>`)}
      ${row('t-s-al', '自動ロック', '操作がない状態がこの時間続くとロックします', `<span class="unit-num">${s.autoLockSec}</span><span class="sub">秒</span><select class="input" style="width:auto" id="t-s-al" aria-labelledby="t-s-al-l" data-on-change="t-set-autolock">${SEC_OPTS([30, 60, 120, 300], s.autoLockSec, '秒')}</select>`)}
      ${row('t-s-hide', 'OSロック・画面非表示で即時ロック', '画面ロック、スリープ、タブの切り替えで保管庫を閉じます', `<button type="button" class="switch" role="switch" id="t-s-hide" aria-checked="${!!s.lockOnHide}" aria-labelledby="t-s-hide-l" data-act="t-set-hide"><span></span></button><span>${s.lockOnHide ? 'オン' : 'オフ'}</span>`)}
      ${row('t-s-clip', 'クリップボードの消去', 'コピーした値をこの時間の後に消去します', `<span class="unit-num">${s.clipboardSec}</span><span class="sub">秒</span><select class="input" style="width:auto" id="t-s-clip" aria-labelledby="t-s-clip-l" data-on-change="t-set-num" data-k="clipboardSec" data-label="クリップボードの消去">${SEC_OPTS([10, 20, 30], s.clipboardSec, '秒')}</select>`)}
      ${row('t-s-mask', '表示の再マスク', '表示した値をこの時間の後に伏せ字に戻します', `<span class="unit-num">${s.remaskSec}</span><span class="sub">秒</span><select class="input" style="width:auto" id="t-s-mask" aria-labelledby="t-s-mask-l" data-on-change="t-set-num" data-k="remaskSec" data-label="表示の再マスク">${SEC_OPTS([10, 20, 30], s.remaskSec, '秒')}</select>`)}
      ${row('t-s-hist', '変更履歴の保存件数', '項目ごとに保存する旧い値の件数です（0〜20）', `<span class="unit-num">${s.historyCount}</span><span class="sub">件</span><input class="input" style="width:88px" type="number" min="0" max="20" step="1" id="t-s-hist" aria-labelledby="t-s-hist-l" value="${s.historyCount}" data-on-change="t-set-hist">`)}
      ${row('t-s-trash', 'ゴミ箱の保持期間', '変更できません', `<span class="unit-num">${s.trashDays}</span><span class="sub">日</span>`)}
      ${row('t-s-lang', '言語', '画面の表示言語です', `<select class="input" style="width:auto" id="t-s-lang" aria-labelledby="t-s-lang-l"><option selected>日本語</option></select>`)}
      <p class="sub" style="margin:16px 0 0">保管庫・物理キー・復旧キーの操作は「バックアップ／キー管理」で行います。</p>`;
    return { head: head('設定', '変更は保管庫に暗号化して保存します', null), body: withSubnav('settings', inner), detail: null };
  };
  async function applySetting(label, fn) { fn(); VD.audit('設定変更', label); await VD.save(); VD.render(); }
  VD.actions['t-set-theme'] = (el) => { if (VD.vault.theme === el.dataset.v) return; applySetting('テーマ', () => { VD.vault.theme = el.dataset.v; }); };
  VD.inputs['t-set-autolock'] = async (el) => {
    const v = +el.value, cur = VD.data.settings.autoLockSec;
    if (v === cur) return;
    if (v > cur) {
      const ok = await confirmBox({ title: '自動ロックまでの時間を長くしますか', lines: [`${cur}秒から${v}秒に変更します。`, '離席中に保管庫が開いたままになる時間が長くなります。'], ok: '長くする' });
      if (!ok) { VD.render(); return; }
    }
    applySetting('自動ロック', () => { VD.data.settings.autoLockSec = v; VD.idle.reset(); });
  };
  VD.actions['t-set-hide'] = async () => {
    const cur = !!VD.data.settings.lockOnHide;
    if (cur) {
      const ok = await confirmBox({ title: '即時ロックをオフにしますか', lines: ['画面ロックや画面の切り替え時に保管庫が閉じなくなります。', '無操作時の自動ロックは引き続き動作します。'], ok: 'オフにする', danger: true });
      if (!ok) return;
    }
    applySetting('OSロック・画面非表示で即時ロック', () => { VD.data.settings.lockOnHide = !cur; });
  };
  VD.inputs['t-set-num'] = (el) => { const v = +el.value; if (![10, 20, 30].includes(v)) return; applySetting(el.dataset.label, () => { VD.data.settings[el.dataset.k] = v; }); };
  VD.inputs['t-set-hist'] = (el) => {
    let v = Math.floor(+el.value); if (!isFinite(v)) v = 0; v = Math.max(0, Math.min(20, v));
    applySetting('変更履歴の保存件数', () => {
      VD.data.settings.historyCount = v;
      VD.data.items.forEach((it) => { if (it.history && it.history.length > v) it.history = it.history.slice(0, v); });
    });
  };

  /* ========== 4. バックアップ／キー管理 ========== */
  VD.views.backup = () => {
    const v = VD.vault, bks = v.backups || [];
    const alert = !v.media
      ? `<div class="alert" role="alert"><span>! 外付け媒体が未接続です。バックアップは未実施です。最終成功：${esc(v.lastBackupAt ? VD.fmtDate(v.lastBackupAt) : 'なし')}</span><span style="font-weight:400">接続時に自動で再実行します</span></div>`
      : `<div class="notice">外付け媒体（デモ）に接続しています。変更を確定するたびに自動でバックアップします。通常時は取り外すことを推奨します。最終成功：${esc(v.lastBackupAt ? VD.fmtDate(v.lastBackupAt) : 'なし')}</div>`;
    const gens = bks.length
      ? bks.map((b, i) => `<tr><td><span class="tag">${VD.pad2(bks.length - i)}</span></td><td style="white-space:nowrap">${esc(VD.fmtDate(b.at))}</td><td class="hide-sm" style="white-space:nowrap">${b.count}件 · 保管庫の世代 ${b.gen}</td>
          <td><span style="white-space:nowrap">${b.verified ? okMark('整合性確認済み') : warnMark('未検証')}</span></td>
          <td class="num"><button type="button" class="btn btn-sm" data-act="t-bk-restore" data-i="${i}"${v.media ? '' : ' disabled'}>この世代に復元</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="sub">まだバックアップはありません。</td></tr>';
    const active = VD.keys.active();
    const keyCards = VD.keys.list().map((k) => {
      const canRevoke = !k.revoked && active.length > 1;
      return `<div class="card" style="display:flex;align-items:center;gap:16px">
        <span aria-hidden="true" style="width:44px;height:44px;border-radius:50%;flex-shrink:0;background:radial-gradient(circle at 50% 50%,var(--surface) 0 7px,var(--brass) 8px 20px,var(--brass-lo) 21px)"></span>
        <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(k.name)}</div>
          <div>${k.revoked ? warnMark('無効化済み') : okMark('登録済み')}</div>
          <div class="sub">登録 ${esc(VD.fmtDate(k.registeredAt))}${k.revoked ? ' · 無効化 ' + esc(VD.fmtDate(k.revokedAt)) : ''}</div></div>
        ${k.revoked ? '' : canRevoke ? `<button type="button" class="btn-link danger" data-act="t-key-revoke" data-id="${esc(k.id)}">無効化</button>` : '<span class="sub" style="max-width:140px">有効なキーが1本だけのため無効化できません</span>'}
      </div>`;
    }).join('');
    const inner = `
      ${alert}
      <div class="setting" style="border-bottom:0"><div><span class="label" id="t-media-l">外付け媒体を接続（デモ）</span><span class="sub">実機では外付けUSB・SSDを接続します</span></div>
        <div style="display:flex;align-items:center;gap:12px"><button type="button" class="switch" role="switch" aria-checked="${!!v.media}" aria-labelledby="t-media-l" data-act="t-bk-media"><span></span></button><span>${v.media ? '接続中' : '未接続'}</span></div></div>
      <div style="margin-top:8px;display:grid;grid-template-columns:minmax(0,1fr);gap:40px">
        <section>
          <div class="row-between" style="margin-bottom:12px"><div style="display:flex;align-items:flex-end;gap:10px"><span class="unit-num" style="font-size:96px">${VD.backup.keep}</span><span style="padding-bottom:8px"><strong>世代を保持</strong><br><span class="sub">世代ごとに認証付き暗号化</span></span></div>
            <button type="button" class="btn btn-primary" data-act="t-bk-run">今すぐバックアップ</button></div>
          <div class="scroll-x" style="position:relative"><table class="ledger compact"><caption class="sr-only">バックアップ世代</caption>
            <thead><tr><th scope="col">世代</th><th scope="col">作成日時</th><th scope="col" class="hide-sm">内容</th><th scope="col">検証</th><th scope="col" class="num"><span class="sr-only">操作</span></th></tr></thead>
            <tbody>${gens}</tbody></table></div>
          <p class="sub">復元には再認証が必要です。成功した後にのみ古い世代を削除します。</p>
        </section>
        <section>
          <h2 class="sec">キー管理</h2>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">${keyCards}
            <div class="card" style="display:flex;align-items:center;gap:16px">
              <span aria-hidden="true" style="position:relative;width:44px;height:32px;flex-shrink:0;border-radius:3px;background:var(--bg-hi);box-shadow:inset 0 0 0 1px var(--line-strong)"><span style="position:absolute;right:-4px;bottom:-4px;width:16px;height:16px;border-radius:50%;background:var(--red-bg)"></span></span>
              <div style="flex:1"><div style="font-weight:600">復旧キー</div><div class="sub">オフライン保管 · キーの追加・無効化のときも再発行されます</div></div></div>
          </div>
          <div class="btns" style="margin-top:12px"><button type="button" class="btn" data-act="t-key-add">${VD.icon('plus')}予備キーを追加</button><button type="button" class="btn" data-act="t-rk-reissue">${VD.icon('refresh')}復旧キーを再発行</button></div>
          <ul class="sub" style="margin:16px 0 0;padding-left:18px">
            <li>両方の物理キーを紛失した場合は復号できません</li>
            <li>変更前のバックアップ・スマホ複製は旧鍵で解錠できる場合があります</li>
            <li>主キー・予備キー・復旧キーは分離して保管してください</li></ul>
        </section></div>`;
    return { head: head('バックアップ・キー管理', '操作ごとに再認証', 'バックアップ／キー管理'), body: withSubnav('backup', inner), detail: null };
  };
  VD.actions['t-bk-media'] = async () => {
    const v = VD.vault;
    v.media = !v.media;
    VD.audit('バックアップ', v.media ? '外付け媒体を接続' : '外付け媒体を取り外し');
    if (v.media) {
      const r = await VD.backup.run(false);
      if (r.ok) VD.toast({ title: '外付け媒体にバックアップしました', duration: 3000 });
    }
    VD.render();
  };
  VD.actions['t-bk-run'] = async () => {
    const r = await VD.backup.run(true);
    if (r.ok) VD.toast({ title: 'バックアップしました', text: `${VD.fmtDate(r.snap.at)} · ${r.snap.count}件`, duration: 3000 });
    else if (r.reason === 'media') VD.toast({ title: '外付け媒体が未接続です', text: '接続するとバックアップを実行します。', kind: 'warn', duration: 5000 });
    else VD.toast({ title: 'バックアップに失敗しました', text: '既存の世代はそのまま残しています。', kind: 'warn', duration: 5000 });
    VD.render();
  };
  VD.actions['t-bk-restore'] = async (el) => {
    const snap = VD.vault.backups[+el.dataset.i]; if (!snap) return;
    const label = `世代 ${VD.pad2(VD.vault.backups.length - +el.dataset.i)}（${VD.fmtDate(snap.at)}）`;
    const tok = await VD.reauth({ op: 'restore', label: 'バックアップから復元', subject: label });
    if (!VD.useToken(tok, null, 'restore')) return;
    const ok = await confirmBox({ title: 'この世代に復元しますか', lines: [`${label}の内容（${snap.count}件）に置き換えます。`, '現在のデータは新しい世代としてバックアップしてから復元します。'], ok: '復元する' });
    if (!ok) return;
    const pre = await VD.backup.run(true);
    if (!pre.ok) { VD.toast({ title: '現在のデータを保全できなかったため、復元を中止しました', kind: 'warn', duration: 6000 }); return; }
    try { await VD.crypto.restoreSnapshot(snap); }
    catch (e) { VD.toast({ title: '整合性を確認できなかったため、復元しませんでした', kind: 'warn', duration: 6000 }); return; }
    VD.session.selectedId = null; VD.session.revealed = {};
    VD.audit('復元', '世代 ' + snap.gen);
    await VD.save();
    VD.toast({ title: '復元しました', text: label, duration: 4000 });
    VD.render();
  };
  VD.actions['t-key-revoke'] = async (el) => {
    const key = VD.keys.byId(el.dataset.id); if (!key || key.revoked) return;
    if (VD.keys.active().length <= 1) { VD.toast({ title: '有効なキーが1本だけのため無効化できません', kind: 'warn', duration: 5000 }); return; }
    const tok = await VD.reauth({ op: 'key-revoke', label: '物理キーを無効化', subject: key.name });
    if (!VD.useToken(tok, null, 'key-revoke')) return;
    const ok = await confirmBox({ title: `${key.name}を無効化しますか`, danger: true, ok: '無効化する',
      lines: ['残ったキーで再暗号化し、復旧キーを再発行します。', '古いバックアップ・複製は旧鍵で開ける場合があります。旧媒体の更新・安全な廃棄を検討してください。'] });
    if (!ok) return;
    const rk = await VD.crypto.revokeKey(key.id);
    if (!rk) { VD.toast({ title: '無効化できませんでした', kind: 'warn', duration: 5000 }); return; }
    VD.audit('鍵管理', `${key.name}を無効化`);
    await VD.save();
    VD.render();
    showRecoveryKey(rk, `${key.name}を無効化し、暗号鍵を更新しました`);
  };
  VD.actions['t-key-add'] = async () => {
    const tok = await VD.reauth({ op: 'key-add', label: '予備キーを追加' });
    if (!VD.useToken(tok, null, 'key-add')) return;
    const res = await VD.crypto.addKey('backup');
    if (!res) { VD.toast({ title: 'キーを追加できませんでした', kind: 'warn', duration: 5000 }); return; }
    const n = VD.keys.list().filter((k) => k.role === 'backup').length;
    if (n > 1) res.key.name = `予備キー${n}`;
    VD.audit('鍵管理', `${res.key.name}を追加`);
    await VD.save();
    VD.render();
    showRecoveryKey(res.recoveryKey, `${res.key.name}を登録し、暗号鍵を更新しました`);
  };

  VD.actions['t-rk-reissue'] = async () => {
    const tok = await VD.reauth({ op: 'rk-reissue', label: '復旧キーを再発行' });
    if (!VD.useToken(tok, null, 'rk-reissue')) return;
    const ok = await confirmBox({ title: '復旧キーを再発行しますか', ok: '再発行する',
      lines: ['今の復旧キーは使えなくなります。暗号鍵も更新します。', '古いバックアップ・複製は旧鍵と古い復旧キーで開ける場合があります。'] });
    if (!ok) return;
    const rk = await VD.crypto.reissueRecoveryKey();
    if (!rk) { VD.toast({ title: '再発行できませんでした', kind: 'warn', duration: 5000 }); return; }
    VD.audit('鍵管理', '復旧キーを再発行');
    await VD.save();
    VD.render();
    showRecoveryKey(rk, '復旧キーを再発行し、暗号鍵を更新しました');
  };

  /* ========== 5. インポート ========== */
  const LIMIT = { bytes: 1024 * 1024, rows: 5000, str: 4096, depth: 8 };
  function parseCsv(text) {
    const rows = []; let row = [], f = '', q = false, i = 0;
    if (text.charCodeAt(0) === 0xfeff) i = 1;
    for (; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"' && f === '') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; if (rows.length > LIMIT.rows + 1) throw new Error(`件数が上限（${LIMIT.rows}件）を超えています`); }
      else f += c;
    }
    if (q) throw new Error('引用符が閉じていません');
    row.push(f); if (row.some((x) => x !== '')) rows.push(row);
    return rows;
  }
  const HEAD = { title: ['name', 'title', '名称', 'タイトル'], url: ['url', 'login_uri', 'website', 'uri'], username: ['username', 'user', 'login', 'id', 'login_username', 'ユーザー名'], password: ['password', 'login_password', 'パスワード'], notes: ['note', 'notes', 'comment', 'extra', 'メモ'] };
  function csvToRecords(rows, chrome) {
    if (!rows.length) throw new Error('データがありません');
    const h = rows[0].map((x) => x.trim().toLowerCase());
    const idx = {}; Object.entries(HEAD).forEach(([k, names]) => { idx[k] = h.findIndex((x) => names.includes(x)); });
    if (chrome && !(h.includes('name') && h.includes('url') && h.includes('username') && h.includes('password'))) throw new Error('Chrome/Edge形式の列（name, url, username, password, note）が見つかりません');
    if (idx.password < 0 && idx.url < 0) throw new Error('password または url の列が見つかりません');
    return rows.slice(1).map((r) => ({ title: r[idx.title] || '', url: r[idx.url] || '', username: r[idx.username] || '', password: r[idx.password] || '', notes: r[idx.notes] || '' }));
  }
  function depthOf(o, d) { if (d > LIMIT.depth) return d; if (o && typeof o === 'object') { let m = d; for (const v of Object.values(o)) { m = Math.max(m, depthOf(v, d + 1)); if (m > LIMIT.depth) break; } return m; } return d; }
  function jsonToRecords(text) {
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error('JSONとして読み込めません'); }
    if (depthOf(j, 0) > LIMIT.depth) throw new Error(`入れ子が深すぎます（上限${LIMIT.depth}階層）`);
    const arr = Array.isArray(j) ? j : j && Array.isArray(j.items) ? j.items : null;
    if (!arr) throw new Error('項目の配列が見つかりません');
    if (arr.length > LIMIT.rows) throw new Error(`件数が上限（${LIMIT.rows}件）を超えています`);
    const s = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
    return arr.filter((x) => x && typeof x === 'object').map((x) => {
      const f = x.fields && typeof x.fields === 'object' ? x.fields : x;
      return { title: s(x.title || x.name), url: s(f.url || f.uri), username: s(f.username || f.user || f.login), password: s(f.password), notes: s(f.notes || f.note) };
    });
  }
  const normUrl = (u) => String(u || '').trim().toLowerCase().replace(/\/+$/, '');
  function classify(recs) {
    const existing = new Set(VD.data.items.filter((it) => it.fields && (it.fields.url || it.fields.username)).map((it) => normUrl(it.fields.url) + '\u0000' + String(it.fields.username || '').trim().toLowerCase()));
    const seen = new Set();
    return recs.map((r) => {
      const row = Object.assign({}, r, { sel: true, status: 'new' });
      const tooLong = Object.values(r).some((v) => typeof v === 'string' && v.length > LIMIT.str);
      let urlOk = true;
      if (r.url) { try { const u = new URL(r.url); urlOk = u.protocol === 'https:' || u.protocol === 'http:'; } catch (e) { urlOk = false; } }
      const key = normUrl(r.url) + '\u0000' + String(r.username || '').trim().toLowerCase();
      if (!row.title) { try { row.title = r.url && urlOk ? new URL(r.url).hostname : ''; } catch (e) { row.title = ''; } }
      if (tooLong) { row.status = 'long'; row.sel = false; row.title = row.title.slice(0, 80); }
      else if (!r.url && !r.password && !r.username && !r.title) { row.status = 'empty'; row.sel = false; }
      else if (!urlOk) { row.status = 'badurl'; row.sel = false; }
      else if ((r.url || r.username) && (existing.has(key) || seen.has(key))) { row.status = 'dup'; row.sel = false; }
      if (r.url || r.username) seen.add(key);
      if (!row.title) row.title = '名称なし';
      return row;
    });
  }
  const STATUS = { new: () => okMark('新規'), dup: () => warnMark('重複（既存の同じURLとID）'), badurl: () => warnMark('URL形式が不正'), long: () => warnMark('文字数が上限を超えています'), empty: () => warnMark('内容がありません') };
  const FORMATS = [['chrome', 'Chrome / Edge（CSV）'], ['csv', 'CSV（汎用）'], ['json', 'JSON'], ['vaultdesk', 'VaultDesk 暗号化ファイル（.vaultdesk）']];
  VD.views.import = () => {
    const st = VD.session.imp || (VD.session.imp = { format: 'chrome', rows: null, error: null, fileName: '', needPw: false, text: null });
    const accept = { chrome: '.csv,text/csv', csv: '.csv,text/csv', json: '.json,application/json', vaultdesk: '.vaultdesk' }[st.format];
    const nSel = st.rows ? st.rows.filter((r) => r.sel).length : 0;
    const preview = st.rows ? `
      <h2 class="sec" style="margin-top:28px">プレビュー</h2>
      <p class="sub" style="margin:0 0 8px">${esc(st.fileName)} · 読み込み ${st.rows.length}件 · 取り込み対象 ${nSel}件</p>
      <div class="scroll-x" style="position:relative;margin:0 -32px"><table class="ledger compact"><caption class="sr-only">取り込む項目</caption>
        <thead><tr><th scope="col"><label class="check" style="min-height:0"><input type="checkbox" data-on-change="t-imp-all"${nSel && nSel === st.rows.filter((r) => r.status === 'new').length ? ' checked' : ''}><span class="sr-only">新規の項目をすべて選択</span></label></th>
          <th scope="col">名称</th><th scope="col" class="hide-sm">URL</th><th scope="col" class="hide-sm">ID</th><th scope="col">判定</th></tr></thead>
        <tbody>${st.rows.slice(0, 500).map((r, i) => `<tr${r.sel ? ' style="background:var(--surface)"' : ''}>
          <td><label class="check" style="min-height:0"><input type="checkbox" data-on-change="t-imp-sel" data-i="${i}"${r.sel ? ' checked' : ''}><span class="sr-only">${esc(r.title)}を取り込む</span></label></td>
          <td class="name">${esc(r.title)}</td><td class="hide-sm" style="word-break:break-all">${esc(r.url || '—')}</td><td class="hide-sm">${esc(r.username || '—')}</td><td>${STATUS[r.status]()}</td></tr>`).join('')}</tbody></table></div>
      ${st.rows.length > 500 ? `<p class="sub">プレビューは先頭500件のみ表示しています（${st.rows.length}件すべてが判定の対象です）。</p>` : ''}
      <div class="btns" style="margin-top:16px"><button type="button" class="btn" data-act="t-imp-reset">やり直す</button>
        <button type="button" class="btn btn-primary" data-act="t-imp-save"${nSel ? '' : ' disabled'}>選択した${nSel}件を暗号化して保存</button></div>` : '';
    const pwForm = st.needPw ? `
      <form data-submit="t-imp-vd" class="form-col" style="margin-top:16px" novalidate>
        <div class="field"><label for="t-imp-pw">ファイル用パスワード</label><input class="input" id="t-imp-pw" type="password" autocomplete="off"><span class="hint">出力時に設定したパスワードです</span></div>
        <button type="submit" class="btn btn-primary">復号してプレビュー</button></form>` : '';
    const inner = `
      <div class="alert" role="note"><span>! 取り込み後、元のファイルは平文のまま残ります。安全に削除してください。クラウド同期フォルダに置かないでください。</span></div>
      <div class="form-col" style="margin-top:20px">
        <div class="field"><label for="t-imp-format">形式</label><select class="input" id="t-imp-format" data-on-change="t-imp-format">${FORMATS.map(([v, l]) => `<option value="${v}"${st.format === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="t-imp-file">ファイル</label><input class="input" style="padding:6px" id="t-imp-file" type="file" accept="${accept}" data-on-change="t-imp-file">
          <span class="hint">上限：1MB・${LIMIT.rows.toLocaleString()}件・1項目${LIMIT.str.toLocaleString()}文字・JSONは${LIMIT.depth}階層まで</span></div>
      </div>
      ${st.error ? `<p class="warn" role="alert">${VD.icon('alert')} ${esc(st.error)}</p>` : ''}
      ${pwForm}${preview}`;
    return { head: head('インポート', 'ファイルはこのPC内でのみ読み込みます', 'インポート'), body: withSubnav('import', inner), detail: null };
  };
  VD.inputs['t-imp-format'] = (el) => { VD.session.imp = { format: el.value, rows: null, error: null, fileName: '', needPw: false, text: null }; VD.render(); };
  VD.inputs['t-imp-file'] = (el) => {
    const st = VD.session.imp; const file = el.files && el.files[0]; if (!file) return;
    Object.assign(st, { rows: null, error: null, needPw: false, text: null, fileName: file.name });
    if (file.size > LIMIT.bytes) { st.error = 'ファイルサイズが上限（1MB）を超えています'; VD.render(); return; }
    const reader = new FileReader();
    reader.onerror = () => { st.error = 'ファイルを読み込めませんでした'; VD.render(); };
    reader.onload = () => {
      const text = String(reader.result || '');
      try {
        if (st.format === 'vaultdesk') { st.text = text; st.needPw = true; }
        else {
          const recs = st.format === 'json' ? jsonToRecords(text) : csvToRecords(parseCsv(text), st.format === 'chrome');
          if (recs.length > LIMIT.rows) throw new Error(`件数が上限（${LIMIT.rows}件）を超えています`);
          if (!recs.length) throw new Error('取り込める項目がありません');
          st.rows = classify(recs);
        }
      } catch (e) { st.error = e.message || '形式が正しくありません'; }
      VD.render();
    };
    reader.readAsText(file);
  };
  VD.submits['t-imp-vd'] = async (form) => {
    const st = VD.session.imp; const pw = form.querySelector('#t-imp-pw').value;
    if (!pw) { st.error = 'ファイル用パスワードを入力してください'; VD.render(); return; }
    try {
      const res = await VD.crypto.importFile(st.text, pw);
      const items = (res.data && Array.isArray(res.data.items) ? res.data.items : []).slice(0, LIMIT.rows);
      const recs = items.map((it) => ({ title: String(it.title || ''), url: String((it.fields && it.fields.url) || ''), username: String((it.fields && (it.fields.username || it.fields.user)) || ''), password: '', notes: '' }));
      st.rows = classify(recs).map((r, i) => Object.assign(r, { item: items[i] }));
      st.needPw = false; st.text = null; st.error = null;
    } catch (e) { st.error = e.message === 'format' ? 'VaultDesk の暗号化ファイルではありません' : e.message === 'kdf' ? '鍵導出の設定が許容範囲外です' : 'パスワードが違うか、ファイルが改ざん・破損しています'; }
    VD.render();
  };
  VD.inputs['t-imp-sel'] = (el) => { const r = VD.session.imp.rows[+el.dataset.i]; if (r) { r.sel = el.checked; VD.render(); } };
  VD.inputs['t-imp-all'] = (el) => { VD.session.imp.rows.forEach((r) => { r.sel = el.checked && r.status === 'new'; }); VD.render(); };
  VD.actions['t-imp-reset'] = () => { const f = VD.session.imp.format; VD.session.imp = { format: f, rows: null, error: null, fileName: '', needPw: false, text: null }; VD.render(); };
  VD.actions['t-imp-save'] = async () => {
    const st = VD.session.imp; const sel = st.rows.filter((r) => r.sel); if (!sel.length) return;
    const t = VD.now();
    sel.forEach((r) => {
      if (r.item) {
        const it = r.item;
        VD.data.items.push({ id: VD.uid(), type: VD.templates[it.type] ? it.type : 'custom', title: String(it.title || '名称なし').slice(0, 200), fields: Object.assign({}, it.fields || {}), folderId: null,
          tags: Array.isArray(it.tags) ? it.tags.map(String).slice(0, 20) : [], favorite: false, pinned: false, createdAt: t, updatedAt: t, lastUsedAt: null,
          customFields: Array.isArray(it.customFields) ? it.customFields.slice(0, 50) : [], history: [] });
      } else {
        VD.data.items.push({ id: VD.uid(), type: 'login', title: r.title.slice(0, 200), fields: { url: r.url, username: r.username, email: '', password: r.password, notes: r.notes }, folderId: null,
          tags: ['imported'], favorite: false, pinned: false, createdAt: t, updatedAt: t, lastUsedAt: null, customFields: [], history: [] });
      }
    });
    VD.audit('インポート', `${sel.length}件`);
    VD.session.imp = { format: st.format, rows: null, error: null, fileName: '', needPw: false, text: null };
    await VD.save();
    VD.toast({ title: `${sel.length}件を暗号化して保存しました`, text: '元のファイルは平文のまま残っています。安全に削除してください。', duration: 6000 });
    VD.render();
  };

  /* ========== 6. エクスポート ========== */
  function folderSubtree(id) {
    const out = new Set([id]); let added = true;
    while (added) { added = false; VD.data.folders.forEach((f) => { if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); added = true; } }); }
    return out;
  }
  function exportTargets(st) {
    if (st.scope === 'folder' && st.folderId) { const set = folderSubtree(st.folderId); return VD.data.items.filter((it) => set.has(it.folderId)); }
    return VD.data.items;
  }
  VD.views.export = () => {
    const st = VD.session.exp || (VD.session.exp = { scope: 'all', folderId: (VD.data.folders[0] || {}).id || '', error: null });
    const n = exportTargets(st).length;
    const inner = `
      <div class="cols">
        <form data-submit="t-exp" novalidate>
          <fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="label" style="margin-bottom:6px">範囲</legend>
            <label class="check"><input type="radio" name="t-exp-scope" value="all" data-on-change="t-exp-scope"${st.scope === 'all' ? ' checked' : ''}>すべての項目（${VD.data.items.length}件）</label>
            <label class="check"><input type="radio" name="t-exp-scope" value="folder" data-on-change="t-exp-scope"${st.scope === 'folder' ? ' checked' : ''}${VD.data.folders.length ? '' : ' disabled'}>選択したフォルダ</label>
            ${st.scope === 'folder' ? `<select class="input" style="margin-top:6px" aria-label="フォルダ" data-on-change="t-exp-folder">${VD.data.folders.map((f) => `<option value="${esc(f.id)}"${st.folderId === f.id ? ' selected' : ''}>${esc(VD.folderPath(f.id))}</option>`).join('')}</select>` : ''}
          </fieldset>
          <div class="field"><label for="t-exp-pw">ファイル用パスワード</label><input class="input" id="t-exp-pw" type="password" autocomplete="new-password" minlength="20"${st.error ? ' aria-invalid="true" aria-describedby="t-exp-err"' : ''}><span class="hint">20文字以上。保管庫のマスターパスワードとは別に設定します</span></div>
          <div class="field"><label for="t-exp-pw2">ファイル用パスワード（確認）</label><input class="input" id="t-exp-pw2" type="password" autocomplete="new-password"></div>
          ${st.error ? `<p class="warn" id="t-exp-err" role="alert">${VD.icon('alert')} ${esc(st.error)}</p>` : ''}
          <ul style="list-style:none;margin:0 0 16px;padding:0" class="stack">
            <li>${warnMark('平文での出力はできません')}</li><li>${subMark('出力には再認証が必要です')}</li><li>${subMark('クラウド同期フォルダへの保存は避けてください')}</li></ul>
          <button type="submit" class="btn btn-primary"${n ? '' : ' disabled'}>${VD.icon('download')}再認証して出力（${n}件）</button>
        </form>
        <div class="card" style="align-self:start">
          <div aria-hidden="true" style="position:relative;height:150px;border-radius:4px;background:var(--bg-hi);box-shadow:inset 0 0 0 1px var(--line-strong);overflow:hidden">
            <div style="position:absolute;inset:0;background:linear-gradient(to bottom right,transparent 49.5%,var(--line-strong) 50%,transparent 50.5%),linear-gradient(to bottom left,transparent 49.5%,var(--line-strong) 50%,transparent 50.5%);background-size:100% 100%;clip-path:polygon(0 0,100% 0,50% 60%)"></div>
            <div style="position:absolute;left:50%;top:60%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:var(--red-bg)"></div></div>
          <p class="serif" style="font-size:28px;margin:12px 0 4px">.vaultdesk</p>
          <dl class="dl"><dt>対象</dt><dd>${n}件</dd><dt>暗号</dt><dd>AES-256-GCM</dd><dt>鍵導出</dt><dd>PBKDF2-SHA-256（${VD.crypto.iterations.toLocaleString()}回）</dd></dl>
          <p class="sub" style="margin:10px 0 0">デモではブラウザ標準の機能で暗号化します。製品版の Argon2id とは異なります。</p></div>
      </div>`;
    return { head: head('エクスポート', '暗号化した .vaultdesk ファイルのみ出力します', 'エクスポート'), body: withSubnav('export', inner), detail: null };
  };
  VD.inputs['t-exp-scope'] = (el) => { VD.session.exp.scope = el.value; VD.session.exp.error = null; VD.render(); };
  VD.inputs['t-exp-folder'] = (el) => { VD.session.exp.folderId = el.value; VD.render(); };
  VD.submits['t-exp'] = async (form) => {
    const st = VD.session.exp;
    const pw = form.querySelector('#t-exp-pw').value, pw2 = form.querySelector('#t-exp-pw2').value;
    if (pw.length < 20) { st.error = 'ファイル用パスワードは20文字以上にしてください'; VD.render(); return; }
    if (pw !== pw2) { st.error = '確認用のパスワードが一致しません'; VD.render(); return; }
    st.error = null;
    const items = exportTargets(st);
    const tok = await VD.reauth({ op: 'export', label: '暗号化ファイルを出力', subject: `${items.length}件` });
    if (!VD.useToken(tok, null, 'export')) return;
    const ids = new Set(items.map((i) => i.folderId).filter(Boolean));
    const text = await VD.crypto.exportFile({ items, folders: VD.data.folders.filter((f) => ids.has(f.id) || st.scope === 'all') }, pw);
    const d = new Date(), name = `vaultdesk-${d.getFullYear()}${VD.pad2(d.getMonth() + 1)}${VD.pad2(d.getDate())}.vaultdesk`;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    VD.audit('エクスポート', `${items.length}件`);
    await VD.save();
    VD.toast({ title: '暗号化ファイルを出力しました', text: name, duration: 5000 });
    VD.render();
  };

  /* ========== 7. 操作履歴 ========== */
  const AUDIT_TABS = [['all', 'すべて'], ['login', 'ログイン'], ['add', '追加'], ['change', '変更'], ['delete', '削除'], ['other', 'その他']];
  const auditCat = (t) => {
    t = String(t);
    if (/ログイン|ロック|復旧/.test(t)) return 'login';
    if (/追加|インポート|登録/.test(t)) return 'add';
    if (/削除|ゴミ箱/.test(t)) return 'delete';
    if (/変更|編集|復元|鍵|キー/.test(t)) return 'change';
    return 'other';
  };
  VD.views.audit = () => {
    const tab = VD.session.auditTab || 'all';
    const all = VD.data.audit;
    const rows = tab === 'all' ? all : all.filter((e) => auditCat(e.type) === tab);
    const fail = (e) => /失敗/.test(e.result);
    const inner = `
      <div class="tabs" role="tablist" aria-label="操作の種類">${AUDIT_TABS.map(([k, l]) => `<button type="button" role="tab" id="t-audit-tab-${k}" aria-selected="${tab === k}" aria-controls="t-audit-panel" data-act="t-audit-tab" data-k="${k}">${l}</button>`).join('')}</div>
      <div id="t-audit-panel" role="tabpanel" aria-labelledby="t-audit-tab-${tab}">
        <div class="scroll-x" style="position:relative;margin:0 -32px"><table class="ledger compact"><caption class="sr-only">操作履歴</caption>
          <thead><tr><th scope="col">番号</th><th scope="col">日時</th><th scope="col">操作</th><th scope="col" class="hide-sm">対象</th><th scope="col">結果</th></tr></thead>
          <tbody>${rows.length ? rows.slice(0, 500).map((e, i) => `<tr${fail(e) ? ' style="background:var(--surface)"' : ''}>
            <td class="serif" style="font-size:18px;font-weight:600">${VD.pad2(i + 1)}</td><td>${esc(VD.fmtDate(e.at))}</td><td>${esc(e.type)}</td><td class="hide-sm">${esc(e.target || '—')}</td>
            <td>${fail(e) ? warnMark(e.result) : okMark(e.result)}</td></tr>`).join('') : '<tr><td colspan="5" class="sub">該当する記録はありません。</td></tr>'}</tbody></table></div>
        <ul class="sub" style="margin:16px 0 0;padding-left:18px"><li>機密値は記録しません</li><li>この履歴は改ざん不能な監査証跡ではありません</li></ul>
      </div>`;
    return { head: head('操作履歴', `${all.length}件 · 機密値を含めずに暗号化して記録します`, '操作履歴'), body: withSubnav('audit', inner), detail: null };
  };
  VD.actions['t-audit-tab'] = (el) => { VD.session.auditTab = el.dataset.k; VD.render(); const b = document.getElementById('t-audit-tab-' + el.dataset.k); if (b) b.focus(); };
})();
