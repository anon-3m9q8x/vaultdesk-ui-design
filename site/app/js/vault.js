/* VaultDesk デモ — 保管庫まわり（一覧・詳細・登録・編集・削除・ゴミ箱・フォルダ） */
(function () {
  'use strict';
  const VD = window.VD;
  const esc = VD.esc;
  const DAY = 86400000;
  const MAXLEN = 4096;
  const SECTION_LABEL = { all: 'すべて', fav: 'お気に入り', pin: 'ピン留め', recent: '最近使用' };

  VD.session.query = VD.session.query || '';
  VD.session.filterType = VD.session.filterType || '';
  VD.session.filterStrength = VD.session.filterStrength || '';

  /* ---------- 共通 ---------- */
  async function persist(msg) {
    try { await VD.save(); if (msg) VD.toast({ title: msg, duration: 3000 }); }
    catch (e) { VD.toast({ title: '保存に失敗しました', text: '変更は反映されていない可能性があります。', kind: 'warn', duration: 6000 }); }
  }
  const tpl = (type) => VD.templates[type] || VD.templates.custom;
  function reuseMap() {
    const m = new Map();
    for (const it of VD.data.items) { const s = VD.primarySecret(it); if (s) m.set(s, (m.get(s) || 0) + 1); }
    return m;
  }
  function strengthCell(it, reuse) {
    const s = VD.primarySecret(it);
    if (!s) return '<span class="sub">—</span>';
    if ((reuse.get(s) || 0) > 1) return `<span class="warn">! 使い回し</span>`;
    const st = VD.strength(s);
    if (st.level <= 1) return `<span class="warn">! ${esc(st.label)}</span>`;
    if (st.level >= 3) return `<span class="okc">${VD.icon('check')}${esc(st.label)}</span>`;
    return `<span>${esc(st.label)}</span>`;
  }
  function folderDepth(id) { let n = 0, f = VD.data.folders.find((x) => x.id === id); while (f && n < 20) { n++; f = VD.data.folders.find((x) => x.id === f.parentId); } return n; }
  function folderOptions(selected, excludeId, maxDepth) {
    const out = [];
    const walk = (parentId, depth) => {
      VD.data.folders.filter((f) => (f.parentId || null) === parentId).sort((a, b) => a.name.localeCompare(b.name, 'ja')).forEach((f) => {
        if (f.id === excludeId) return;
        if (maxDepth == null || depth < maxDepth) out.push(`<option value="${f.id}"${f.id === selected ? ' selected' : ''}>${esc(VD.folderPath(f.id))}</option>`);
        walk(f.id, depth + 1);
      });
    };
    walk(null, 0);
    return out.join('');
  }
  function descendants(id) { const out = [id]; for (let i = 0; i < out.length; i++) VD.data.folders.filter((f) => f.parentId === out[i]).forEach((f) => out.push(f.id)); return out; }

  /* ---------- 一覧 ---------- */
  function listItems(route) {
    const d = VD.data;
    let items;
    if (route.section === 'recent') items = d.recent.map((r) => VD.findItem(r.id)).filter(Boolean);
    else items = d.items.slice();
    if (route.section === 'fav') items = items.filter((i) => i.favorite);
    if (route.section === 'pin') items = items.filter((i) => i.pinned);
    if (route.section === 'folder') { const ids = descendants(route.folderId); items = items.filter((i) => ids.includes(i.folderId)); }
    const q = VD.session.query.trim().toLowerCase();
    if (q) items = items.filter((i) => [i.title, i.fields.url, i.fields.username, i.fields.email, i.fields.ssid, i.fields.service, i.fields.host, VD.typeLabel(i.type), ...(i.tags || [])].some((v) => v && String(v).toLowerCase().includes(q)));
    if (VD.session.filterType) items = items.filter((i) => i.type === VD.session.filterType);
    if (VD.session.filterStrength) {
      items = items.filter((i) => {
        const s = VD.primarySecret(i); if (!s) return false;
        const lv = VD.strength(s).level;
        return VD.session.filterStrength === 'weak' ? lv <= 1 : VD.session.filterStrength === 'mid' ? lv === 2 : lv >= 3;
      });
    }
    if (route.section !== 'recent') {
      const k = d.settings.sort || 'updated';
      const cmp = { updated: (a, b) => b.updatedAt - a.updatedAt, created: (a, b) => b.createdAt - a.createdAt, name: (a, b) => a.title.localeCompare(b.title, 'ja'), used: (a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0) }[k] || ((a, b) => b.updatedAt - a.updatedAt);
      items.sort((a, b) => (b.pinned - a.pinned) || cmp(a, b));
    }
    return items;
  }

  function listHead(route, count) {
    const label = route.section === 'folder' ? (VD.folderPath(route.folderId) || 'フォルダ') : SECTION_LABEL[route.section] || 'すべて';
    const typeOpts = Object.entries(VD.templates).map(([k, t]) => `<option value="${k}"${VD.session.filterType === k ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
    const sOpt = (v, l) => `<option value="${v}"${VD.session.filterStrength === v ? ' selected' : ''}>${l}</option>`;
    const sort = VD.data.settings.sort || 'updated';
    const so = (v, l) => `<option value="${v}"${sort === v ? ' selected' : ''}>${l}</option>`;
    return `<div class="page-head">
      <div class="left"><span class="big-num" aria-hidden="true">${count}</span><span style="padding-bottom:6px"><span class="sr-only">${count}</span>件 / ${esc(label)}</span>
        ${route.section === 'folder' ? `<span class="btns" style="padding-bottom:4px;margin-left:12px"><button type="button" class="btn btn-sm" data-act="v-folder-rename" data-id="${route.folderId}">名前を変更</button><button type="button" class="btn btn-sm btn-danger" data-act="v-folder-delete" data-id="${route.folderId}">削除</button></span>` : ''}</div>
      <div class="toolbar">
        <label for="v-q" class="sub">検索</label>
        <input class="input" type="search" id="v-q" style="width:240px" placeholder="名称・URL・タグ" value="${esc(VD.session.query)}" data-on-input="v-query" autocomplete="off">
        <label class="sr-only" for="v-ft">種別で絞り込み</label>
        <select class="input" id="v-ft" style="width:auto" data-on-input="v-filter-type"><option value="">種別：すべて</option>${typeOpts}</select>
        <label class="sr-only" for="v-fs">強度で絞り込み</label>
        <select class="input" id="v-fs" style="width:auto" data-on-input="v-filter-strength">${sOpt('', '強度：すべて')}${sOpt('weak', '弱い以下')}${sOpt('mid', '普通')}${sOpt('strong', '強い以上')}</select>
        ${route.section === 'recent' ? '' : `<label class="sr-only" for="v-sort">並び替え</label><select class="input" id="v-sort" style="width:auto" data-on-input="v-sort">${so('updated', '更新日順')}${so('created', '登録日順')}${so('name', '名称順')}${so('used', '利用日順')}</select>`}
      </div></div>`;
  }

  function emptyBlock(filtered) {
    return `<div class="empty">
      <div class="board" aria-hidden="true">${'<span class="hook"></span>'.repeat(6)}</div>
      <h2>${filtered ? '一致する項目はありません' : 'まだ項目がありません'}</h2>
      <p class="sub">${filtered ? '名称・URL・タグ・ID・メール・種別を対象に検索しています。絞り込み条件も確認してください。' : '新規登録から項目を追加できます。'}</p>
      <div class="btns">${filtered ? '<button type="button" class="btn" data-act="v-clear-search">検索と絞り込みをクリア</button>' : ''}<button type="button" class="btn${filtered ? '-link' : ' btn-primary'}" data-act="nav" data-name="new">新規登録</button></div></div>`;
  }

  function statusBar(count) {
    const bk = VD.vault.media
      ? `<span>最終バックアップ：${esc(VD.fmtDate(VD.vault.lastBackupAt))}</span>`
      : `<span class="warn">! 外付け媒体が未接続のためバックアップ未実施</span>`;
    return `<div class="statusbar"><span>${count}件 · すべて暗号化して保存</span>${bk}</div>`;
  }

  function secretRow(it, key, label, value) {
    const k = it.id + ':' + key;
    const shown = VD.isRevealed(it.id, key);
    return `<dt>${esc(label)}</dt><dd><span>${shown ? `<span class="secret revealed">${esc(value)}</span><br><span class="sub" data-remask="${esc(k)}"></span>` : `<span class="secret">${value ? '••••••••••••' : '<span class="sub">—</span>'}</span>`}</span>
      ${value ? `<span class="btns" style="flex-wrap:nowrap">${shown ? `<button type="button" class="btn btn-sm" data-act="v-hide" data-id="${it.id}" data-key="${esc(key)}">${VD.icon('eyeoff')}隠す</button>` : `<button type="button" class="btn btn-sm" data-act="v-reveal" data-id="${it.id}" data-key="${esc(key)}" data-label="${esc(label)}" aria-label="${esc(label)}を再認証して表示">${VD.icon('eye')}表示</button>`}<button type="button" class="btn btn-sm" data-act="v-copy-secret" data-id="${it.id}" data-key="${esc(key)}" data-label="${esc(label)}" aria-label="${esc(label)}を再認証してコピー">${VD.icon('copy')}コピー</button></span>` : ''}</dd>`;
  }
  function plainRow(it, f, value) {
    let shown;
    if (!value) shown = '<span class="sub">—</span>';
    else if (f.type === 'url' && /^https?:\/\//i.test(value)) shown = `<a href="${esc(value)}" target="_blank" rel="noopener noreferrer">${esc(value)}</a>`;
    else shown = `<span style="white-space:pre-wrap">${esc(value)}</span>`;
    const copy = value && f.type !== 'textarea' ? `<button type="button" class="btn btn-sm" data-act="v-copy-plain" data-id="${it.id}" data-key="${esc(f.key)}" data-label="${esc(f.label)}" aria-label="${esc(f.label)}をコピー">${VD.icon('copy')}コピー</button>` : '';
    return `<dt>${esc(f.label)}</dt><dd><span>${shown}</span>${copy}</dd>`;
  }

  function detailPanel() {
    const it = VD.findItem(VD.session.selectedId);
    if (!it) return `<button type="button" class="btn btn-sm back-btn" data-act="v-back">${VD.icon('left')}一覧</button><p class="sub">項目を選択すると詳細を表示します</p>`;
    const t = tpl(it.type), s = VD.data.settings;
    const rows = t.fields.map((f) => (f.secret ? secretRow(it, f.key, f.label, it.fields[f.key] || '') : plainRow(it, f, it.fields[f.key] || ''))).join('');
    const cf = (it.customFields || []).map((c) => (c.secret ? secretRow(it, c.id, c.label || '（名称なし）', c.value || '') : plainRow(it, { key: 'cf:' + c.id, label: c.label || '（名称なし）' }, c.value || ''))).join('');
    const hist = (it.history || []).length;
    return `<button type="button" class="btn btn-sm back-btn" data-act="v-back" style="align-self:flex-start">${VD.icon('left')}一覧</button>
      <div class="detail-head"><span class="tag tag-lg" aria-hidden="true">${VD.itemNo(it)}</span>
        <div style="display:flex;flex-direction:column;gap:4px;min-width:0;padding-bottom:6px"><h2 class="detail-title">${esc(it.title)}</h2><span class="sub">${esc(VD.typeLabel(it.type))} · 番号札 ${VD.itemNo(it)}</span>
        <span class="btns" style="margin-top:8px"><button type="button" class="btn btn-sm" data-act="v-edit" data-id="${it.id}">${VD.icon('edit')}編集</button></span></div></div>
      <div class="btns">
        <button type="button" class="btn btn-sm" data-act="v-fav" data-id="${it.id}" aria-pressed="${!!it.favorite}">${VD.icon('star')}${it.favorite ? 'お気に入り済み' : 'お気に入り'}</button>
        <button type="button" class="btn btn-sm" data-act="v-pin" data-id="${it.id}" aria-pressed="${!!it.pinned}">${VD.icon('pin')}${it.pinned ? 'ピン留め済み' : 'ピン留め'}</button>
      </div>
      <dl class="dl">${rows}${cf}
        <dt>フォルダ</dt><dd>${it.folderId ? esc(VD.folderPath(it.folderId)) : '<span class="sub">なし</span>'}</dd>
        <dt>タグ</dt><dd><span>${(it.tags || []).length ? it.tags.map((g) => `<span class="chip">${esc(g)}</span>`).join('') : '<span class="sub">なし</span>'}</span></dd>
        <dt>登録</dt><dd>${esc(VD.fmtDate(it.createdAt))}</dd>
        <dt>更新</dt><dd>${esc(VD.fmtDate(it.updatedAt))}</dd>
        <dt>最終利用</dt><dd>${esc(VD.fmtDate(it.lastUsedAt))}</dd>
        <dt>変更履歴</dt><dd><span>${hist}件${s.historyCount === 0 ? '（保存しない設定）' : ''}</span>${hist && s.historyCount > 0 ? `<button type="button" class="btn btn-sm" data-act="v-history" data-id="${it.id}">再認証して表示</button>` : ''}</dd>
      </dl>
      <p class="sub" style="margin:0">表示は${s.remaskSec}秒後に再マスク、コピーは${s.clipboardSec}秒後にクリップボードから消去されます。表示・コピーのたびにパスワードと物理キーで再認証します。</p>
      <div class="row-between" style="margin-top:auto"><span class="sub">${it.favorite ? 'お気に入り' : ''}${it.favorite && it.pinned ? ' · ' : ''}${it.pinned ? 'ピン留め' : ''}</span><button type="button" class="btn-link danger" data-act="v-delete" data-id="${it.id}">ゴミ箱へ移動</button></div>`;
  }

  VD.views.list = (route) => {
    const items = listItems(route);
    const reuse = reuseMap();
    const filtered = !!(VD.session.query.trim() || VD.session.filterType || VD.session.filterStrength);
    const sel = VD.session.selectedId;
    const rows = items.map((it) => `<tr class="row" data-act="v-select" data-id="${it.id}" aria-selected="${it.id === sel}">
        <td><span class="tag" aria-hidden="true">${VD.itemNo(it)}</span></td>
        <td class="name"><button type="button" data-act="v-select" data-id="${it.id}" aria-label="${esc(it.title)}（番号札 ${VD.itemNo(it)}）を選択">${esc(it.title)}</button>${it.favorite || it.pinned ? `<span class="marks">${it.favorite ? VD.icon('star', 'お気に入り') : ''}${it.pinned ? VD.icon('pin', 'ピン留め') : ''}</span>` : ''}</td>
        <td class="sub hide-sm">${esc(VD.typeLabel(it.type))}</td>
        <td>${strengthCell(it, reuse)}</td>
        <td class="num hide-sm">${esc(VD.fmtDay(it.updatedAt))}</td></tr>`).join('');
    const table = items.length ? `<div class="scroll-x"><table class="ledger"><caption class="sr-only">項目の一覧</caption><thead><tr><th scope="col">番号札</th><th scope="col">名称</th><th scope="col" class="hide-sm">種別</th><th scope="col">強度</th><th scope="col" class="num hide-sm">更新日</th></tr></thead><tbody>${rows}</tbody></table></div>` : emptyBlock(filtered || route.section !== 'all');
    return { head: listHead(route, items.length), body: table + statusBar(items.length), detail: detailPanel() };
  };

  /* 一覧の操作 */
  VD.inputs['v-query'] = (el) => { VD.session.query = el.value; VD.render(); };
  VD.inputs['v-filter-type'] = (el) => { VD.session.filterType = el.value; VD.render(); };
  VD.inputs['v-filter-strength'] = (el) => { VD.session.filterStrength = el.value; VD.render(); };
  VD.inputs['v-sort'] = (el) => { VD.data.settings.sort = el.value; VD.render(); persist(); };
  VD.actions['v-clear-search'] = () => { VD.session.query = ''; VD.session.filterType = ''; VD.session.filterStrength = ''; VD.render(); };
  VD.actions['v-select'] = (el) => { VD.select(el.dataset.id); VD.after.push(() => { const b = document.querySelector('.detail [data-act="v-edit"]'); if (b && window.innerWidth <= 900) b.focus(); }); };
  VD.actions['v-back'] = () => { VD.session.detailOpen = false; VD.render(); };
  VD.actions['v-edit'] = (el) => { VD.session.draft = null; VD.go({ name: 'edit', id: el.dataset.id }); };
  VD.actions['v-reveal'] = (el) => VD.reveal(el.dataset.id, el.dataset.key, el.dataset.label);
  VD.actions['v-hide'] = (el) => { delete VD.session.revealed[el.dataset.id + ':' + el.dataset.key]; VD.render(); };
  VD.actions['v-copy-secret'] = (el) => VD.copySecret(el.dataset.id, el.dataset.key, el.dataset.label);
  VD.actions['v-copy-plain'] = async (el) => {
    const it = VD.findItem(el.dataset.id); if (!it) return;
    const key = el.dataset.key;
    const v = key.startsWith('cf:') ? ((it.customFields || []).find((c) => c.id === key.slice(3)) || {}).value : it.fields[key];
    try { await navigator.clipboard.writeText(v || ''); VD.toast({ title: `${el.dataset.label}をコピーしました`, duration: 3000 }); VD.touchRecent(it.id, 'コピー'); persist(); }
    catch (e) { VD.toast({ title: 'クリップボードに書き込めませんでした', text: 'ブラウザの許可を確認してください', kind: 'warn', duration: 5000 }); }
  };
  VD.actions['v-fav'] = async (el) => { const it = VD.findItem(el.dataset.id); if (!it) return; it.favorite = !it.favorite; VD.render(); await persist(it.favorite ? 'お気に入りに追加しました' : 'お気に入りから外しました'); };
  VD.actions['v-pin'] = async (el) => { const it = VD.findItem(el.dataset.id); if (!it) return; it.pinned = !it.pinned; VD.render(); await persist(it.pinned ? 'ピン留めしました' : 'ピン留めを外しました'); };
  VD.actions['v-history'] = async (el) => {
    const it = VD.findItem(el.dataset.id); if (!it) return;
    const tok = await VD.reauth({ recordId: it.id, op: 'reveal', label: '変更履歴を表示', subject: it.title });
    if (!VD.useToken(tok, it.id, 'reveal')) return;
    VD.audit('表示', it.title + '（変更履歴）');
    const rows = (it.history || []).map((h) => `<tr><td>${esc(h.label || h.key)}</td><td><span class="secret revealed">${esc(h.value)}</span></td><td class="num">${esc(VD.fmtDate(h.changedAt))}</td></tr>`).join('');
    VD.modal.open({ label: '変更履歴', wide: true, html: `<h2>変更履歴</h2><p class="sub">${esc(it.title)} · ${VD.data.settings.remaskSec}秒後に閉じます</p><div class="scroll-x"><table class="ledger compact"><thead><tr><th scope="col">項目</th><th scope="col">旧値</th><th scope="col" class="num">変更日時</th></tr></thead><tbody>${rows}</tbody></table></div><div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">閉じる</button></div>` });
    const st = VD.modal.stack; setTimeout(() => { if (VD.modal.stack === st) VD.modal.close(); }, VD.data.settings.remaskSec * 1000);
  };

  /* ---------- 削除 ---------- */
  VD.actions['v-delete'] = (el) => {
    const it = VD.findItem(el.dataset.id); if (!it) return;
    VD.modal.open({ danger: true, label: '削除の確認', html: `<div style="display:flex;gap:12px;align-items:flex-start"><span class="warn" style="margin-top:6px">${VD.icon('trash')}</span><h2>${esc(it.title)}をゴミ箱へ移動しますか</h2></div>
      <p>7日以内であればゴミ箱から復元できます。期限後は削除されます。</p>
      <p class="sub">バックアップやスマホの複製には、削除後もこの項目が残る場合があります。</p>
      <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button><button type="button" class="btn btn-danger-fill" data-act="v-delete-confirm" data-id="${it.id}">ゴミ箱へ移動</button></div>` });
  };
  VD.actions['v-delete-confirm'] = async (el) => {
    const d = VD.data, it = VD.findItem(el.dataset.id); if (!it) return;
    d.items = d.items.filter((x) => x !== it);
    d.recent = d.recent.filter((r) => r.id !== it.id);
    d.trash.unshift({ item: it, deletedAt: VD.now() });
    for (const k of Object.keys(VD.session.revealed)) if (k.startsWith(it.id + ':')) delete VD.session.revealed[k];
    VD.session.selectedId = null; VD.session.detailOpen = false;
    VD.audit('削除', it.title);
    VD.modal.close(true); VD.render();
    await persist('ゴミ箱へ移動しました');
  };

  /* ---------- 登録・編集 ---------- */
  function blankDraft(type) {
    return { mode: 'new', id: null, type: type || 'login', title: '', fields: {}, folderId: VD.session.route.section === 'folder' ? VD.session.route.folderId || null : null, tags: [], customFields: [], errors: {}, show: {}, tagInput: '' };
  }
  function draftFromItem(it) {
    return { mode: 'edit', id: it.id, type: it.type, title: it.title, fields: Object.assign({}, it.fields), folderId: it.folderId || null, tags: (it.tags || []).slice(), customFields: (it.customFields || []).map((c) => Object.assign({}, c)), errors: {}, show: {}, tagInput: '' };
  }
  const snap = (dr) => JSON.stringify({ t: dr.type, ti: dr.title, f: dr.fields, fo: dr.folderId, tg: dr.tags, c: dr.customFields });
  function ensureDraft(route) {
    let dr = VD.session.draft;
    if (route.name === 'new' && (!dr || dr.mode !== 'new')) { dr = VD.session.draft = blankDraft(); dr.orig = snap(dr); }
    if (route.name === 'edit' && (!dr || dr.mode !== 'edit' || dr.id !== route.id)) {
      const it = VD.findItem(route.id); if (!it) return null;
      dr = VD.session.draft = draftFromItem(it); dr.orig = snap(dr);
    }
    return dr;
  }
  function meter(key, val) {
    const st = VD.strength(val || '');
    const on = st.level + 1;
    const cls = st.level < 0 ? '' : st.level <= 1 ? ' bad' : st.level >= 3 ? ' good' : '';
    return `<div id="v-meter-${esc(key)}" class="row-between" style="margin-top:4px"><div class="meter${cls}" style="flex:1;max-width:240px" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<span class="${i < on ? 'on' : ''}"></span>`).join('')}</div><span class="sub">強度：${esc(st.label)}${st.level >= 0 ? `（約${st.bits}ビット）` : ''}${st.issues.length ? ' · ' + esc(st.issues.join('・')) : ''}</span></div>`;
  }
  function fieldInput(dr, f) {
    const id = `v-f-${f.key}`, val = dr.fields[f.key] || '', err = dr.errors['f:' + f.key];
    const a = `id="${id}" data-on-input="v-draft" data-field="f:${esc(f.key)}"${err ? ` aria-invalid="true" aria-describedby="${id}-err"` : ''}`;
    let ctl;
    if (f.type === 'textarea') ctl = `<textarea class="input" ${a} rows="3">${esc(val)}</textarea>`;
    else if (f.type === 'select') ctl = `<select class="input" ${a}><option value="">選択してください</option>${f.options.map((o) => `<option${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.secret) {
      ctl = `<div class="input-row"><input class="input" ${a} type="${dr.show[f.key] ? 'text' : 'password'}" value="${esc(val)}" autocomplete="off" spellcheck="false">
        <button type="button" class="btn" data-act="v-show-toggle" data-key="${esc(f.key)}" aria-pressed="${!!dr.show[f.key]}" aria-label="${esc(f.label)}の表示切替">${VD.icon(dr.show[f.key] ? 'eyeoff' : 'eye')}${dr.show[f.key] ? '隠す' : '表示'}</button>
        ${f.gen ? `<button type="button" class="btn" data-act="v-gen" data-key="${esc(f.key)}">${VD.icon('dice')}生成</button>` : ''}</div>${f.gen ? meter(f.key, val) : ''}`;
    } else ctl = `<input class="input" ${a} type="${f.type === 'url' ? 'url' : f.type === 'email' ? 'email' : f.type === 'date' ? 'date' : 'text'}" value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} autocomplete="off">`;
    return `<div class="field"><label for="${id}">${esc(f.label)}</label>${ctl}${err ? `<span class="err" id="${id}-err">! ${esc(err)}</span>` : ''}</div>`;
  }
  function formView(route) {
    const dr = ensureDraft(route);
    if (!dr) return { head: `<div class="page-head"><h1 class="page-title">編集</h1></div>`, body: `<div class="page-body"><p>項目が見つかりません。</p><button type="button" class="btn" data-act="nav" data-name="list" data-section="all">一覧へ戻る</button></div>`, detail: null };
    const t = tpl(dr.type), isNew = dr.mode === 'new';
    const no = isNew ? VD.pad2(VD.data.items.length + 1) : VD.itemNo(VD.findItem(dr.id));
    const typeList = isNew ? `<div style="width:240px;flex-shrink:0"><div class="sub" style="margin-bottom:8px" id="v-type-label">テンプレート</div><div class="stack" style="gap:0" role="group" aria-labelledby="v-type-label">${Object.entries(VD.templates).map(([k, x]) => `<button type="button" class="nav-item" style="color:var(--ink);border-bottom:1px solid var(--line);border-radius:0;height:40px" data-act="v-type" data-type="${k}"${dr.type === k ? ' aria-current="true" aria-pressed="true"' : ' aria-pressed="false"'}>${esc(x.label)}</button>`).join('')}</div></div>` : '';
    const titleErr = dr.errors.title;
    const cfs = dr.customFields.map((c, i) => `<div class="card" style="padding:12px;margin-bottom:8px"><div class="input-row" style="flex-wrap:wrap">
        <label class="sr-only" for="v-cfl-${i}">カスタムフィールド${i + 1}の名称</label><input class="input" id="v-cfl-${i}" style="max-width:180px" placeholder="名称" value="${esc(c.label)}" data-on-input="v-draft" data-field="cfl:${i}">
        <label class="sr-only" for="v-cfv-${i}">カスタムフィールド${i + 1}の値</label><input class="input" id="v-cfv-${i}" type="${c.secret && !dr.show['cf' + i] ? 'password' : 'text'}" placeholder="値" value="${esc(c.value)}" data-on-input="v-draft" data-field="cfv:${i}" autocomplete="off">
        <label class="check"><input type="checkbox" id="v-cfs-${i}" data-on-input="v-draft" data-field="cfs:${i}"${c.secret ? ' checked' : ''}>機密値</label>
        <button type="button" class="btn btn-sm" data-act="v-cf-del" data-i="${i}" aria-label="カスタムフィールド${i + 1}を削除">${VD.icon('x')}</button></div>
        ${dr.errors['cf:' + i] ? `<span class="err">! ${esc(dr.errors['cf:' + i])}</span>` : ''}</div>`).join('');
    const body = `<div class="page-body"><form data-submit="v-save" novalidate style="display:flex;gap:40px;align-items:flex-start;flex-wrap:wrap">
      ${typeList}
      <div style="flex:1 1 420px;max-width:640px;min-width:0">
        <div class="field"><label for="v-title">名称 <span class="warn" aria-hidden="true">※</span><span class="sr-only">（必須）</span></label><input class="input" id="v-title" value="${esc(dr.title)}" data-on-input="v-draft" data-field="title" autocomplete="off" required${titleErr ? ' aria-invalid="true" aria-describedby="v-title-err"' : ''}>${titleErr ? `<span class="err" id="v-title-err">! ${esc(titleErr)}</span>` : ''}</div>
        ${t.fields.map((f) => fieldInput(dr, f)).join('')}
        <div class="field"><label for="v-folder">フォルダ</label><select class="input" id="v-folder" data-on-input="v-draft" data-field="folder"><option value="">なし</option>${folderOptions(dr.folderId)}</select></div>
        <div class="field"><label for="v-tag-in">タグ</label><div class="input" style="height:auto;min-height:38px;display:flex;flex-wrap:wrap;align-items:center;gap:2px;padding:4px 8px">
          ${dr.tags.map((g, i) => `<span class="chip">${esc(g)}<button type="button" data-act="v-tag-del" data-i="${i}" aria-label="タグ ${esc(g)} を削除">×</button></span>`).join('')}
          <input id="v-tag-in" style="border:0;background:transparent;outline:none;flex:1;min-width:120px;height:28px" placeholder="入力してEnterかカンマで追加" value="${esc(dr.tagInput)}" data-on-input="v-tag-typing" autocomplete="off"></div>${dr.errors.tags ? `<span class="err">! ${esc(dr.errors.tags)}</span>` : ''}</div>
        <div class="field"><span class="label">カスタムフィールド</span>${cfs}<button type="button" class="btn-link" data-act="v-cf-add" style="align-self:flex-start">＋ カスタムフィールドを追加</button></div>
        <div class="btns" style="margin-top:8px"><button type="button" class="btn" data-act="v-cancel">キャンセル</button><button type="submit" class="btn btn-primary">${isNew ? '暗号化して保存' : '変更を確認'}</button></div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding-top:4px"><span class="tag tag-md" aria-hidden="true">${no}</span><span class="sub">${isNew ? '新しい番号札' : '番号札 ' + no}</span></div>
    </form></div>`;
    const head = `<div class="page-head"><div><h1 class="page-title">${isNew ? '新規登録' : '編集'}</h1>${isNew ? '' : `<div class="sub" style="margin-top:8px">${esc(VD.findItem(dr.id).title)}</div>`}</div><span class="sub">保存時に暗号化します</span></div>`;
    return { head, body, detail: null };
  }
  VD.views.new = formView;
  VD.views.edit = formView;

  VD.inputs['v-draft'] = (el) => {
    const dr = VD.session.draft; if (!dr) return;
    const f = el.dataset.field;
    if (f === 'title') { dr.title = el.value; if (dr.errors.title) { delete dr.errors.title; } }
    else if (f === 'folder') dr.folderId = el.value || null;
    else if (f.startsWith('f:')) {
      const key = f.slice(2); dr.fields[key] = el.value; delete dr.errors[f];
      const m = document.getElementById('v-meter-' + key);
      if (m) { const tmp = document.createElement('div'); tmp.innerHTML = meter(key, el.value); m.replaceWith(tmp.firstElementChild); }
    } else if (f.startsWith('cfl:')) dr.customFields[+f.slice(4)].label = el.value;
    else if (f.startsWith('cfv:')) dr.customFields[+f.slice(4)].value = el.value;
    else if (f.startsWith('cfs:')) { dr.customFields[+f.slice(4)].secret = el.checked; VD.render(); }
  };
  VD.actions['v-type'] = (el) => { const dr = VD.session.draft; if (!dr) return; dr.type = el.dataset.type; dr.errors = {}; VD.render(); };
  VD.actions['v-show-toggle'] = (el) => { const dr = VD.session.draft; if (!dr) return; dr.show[el.dataset.key] = !dr.show[el.dataset.key]; VD.render(); };
  VD.actions['v-gen'] = (el) => {
    const dr = VD.session.draft; if (!dr) return;
    dr.fields[el.dataset.key] = VD.gen.chars({ length: 24, upper: 1, lower: 1, digits: 1, symbols: 1 });
    dr.show[el.dataset.key] = true; delete dr.errors['f:' + el.dataset.key];
    VD.render();
    VD.toast({ title: '24文字のパスワードを生成しました', text: '生成した値の履歴は保存しません。', duration: 3000 });
  };
  function addTag(dr, raw) {
    const parts = raw.split(/[,、]/).map((s) => s.trim()).filter(Boolean);
    for (const p of parts) {
      if (p.length > 64) { dr.errors.tags = 'タグは64文字以内にしてください'; continue; }
      if (!dr.tags.includes(p)) dr.tags.push(p);
    }
  }
  VD.inputs['v-tag-typing'] = (el) => {
    const dr = VD.session.draft; if (!dr) return;
    if (/[,、]/.test(el.value)) { addTag(dr, el.value); dr.tagInput = ''; VD.render(); }
    else dr.tagInput = el.value;
  };
  document.addEventListener('keydown', (e) => {
    if (e.target && e.target.id === 'v-tag-in') {
      const dr = VD.session.draft; if (!dr) return;
      if (e.key === 'Enter') { e.preventDefault(); if (e.target.value.trim()) { addTag(dr, e.target.value); dr.tagInput = ''; VD.render(); } }
      else if (e.key === 'Backspace' && !e.target.value && dr.tags.length) { dr.tags.pop(); VD.render(); }
    }
  });
  VD.actions['v-tag-del'] = (el) => { const dr = VD.session.draft; if (!dr) return; dr.tags.splice(+el.dataset.i, 1); VD.render(); VD.after.push(() => { const i = document.getElementById('v-tag-in'); if (i) i.focus(); }); };
  VD.actions['v-cf-add'] = () => { const dr = VD.session.draft; if (!dr) return; dr.customFields.push({ id: VD.uid(), label: '', value: '', secret: false }); VD.render(); VD.after.push(() => { const i = document.getElementById(`v-cfl-${dr.customFields.length - 1}`); if (i) i.focus(); }); };
  VD.actions['v-cf-del'] = (el) => { const dr = VD.session.draft; if (!dr) return; dr.customFields.splice(+el.dataset.i, 1); VD.render(); };

  function backToList(id) {
    VD.session.draft = null;
    if (id) { VD.session.selectedId = id; VD.session.detailOpen = true; }
    VD.go({ name: 'list', section: 'all' });
  }
  VD.actions['v-cancel'] = () => {
    const dr = VD.session.draft;
    if (dr && dr.tagInput.trim()) addTag(dr, dr.tagInput);
    if (dr && snap(dr) !== dr.orig) {
      VD.modal.open({ label: '変更の破棄', html: `<h2>保存していない変更があります</h2><p>入力した内容を破棄して戻りますか。</p><div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">入力に戻る</button><button type="button" class="btn btn-danger" data-act="v-discard">破棄して戻る</button></div>` });
      return;
    }
    backToList(dr && dr.mode === 'edit' ? dr.id : VD.session.selectedId);
  };
  VD.actions['v-discard'] = () => { const dr = VD.session.draft; VD.modal.close(true); backToList(dr && dr.mode === 'edit' ? dr.id : null); };

  function validate(dr) {
    const errs = {}, t = tpl(dr.type);
    if (!dr.title.trim()) errs.title = '名称を入力してください';
    else if (dr.title.length > MAXLEN) errs.title = `${MAXLEN}文字以内にしてください`;
    for (const f of t.fields) {
      const v = dr.fields[f.key] || '';
      if (v.length > MAXLEN) { errs['f:' + f.key] = `${MAXLEN}文字以内にしてください`; continue; }
      if (f.type === 'url' && v) { let ok = false; try { const u = new URL(v); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch (e) { ok = false; } if (!ok) errs['f:' + f.key] = 'http:// または https:// で始まるURLを入力してください'; }
      if (f.type === 'email' && v && !/^[^\s@]+@[^\s@]+$/.test(v)) errs['f:' + f.key] = 'メールアドレスの形式を確認してください';
    }
    dr.customFields.forEach((c, i) => { if ((c.label || '').length > MAXLEN || (c.value || '').length > MAXLEN) errs['cf:' + i] = `${MAXLEN}文字以内にしてください`; else if (!c.label.trim() && c.value) errs['cf:' + i] = '名称を入力してください'; });
    return errs;
  }
  function focusFirstError(errs) {
    const k = Object.keys(errs)[0]; if (!k) return;
    const id = k === 'title' ? 'v-title' : k.startsWith('f:') ? 'v-f-' + k.slice(2) : k.startsWith('cf:') ? 'v-cfl-' + k.slice(3) : 'v-tag-in';
    VD.after.push(() => { const el = document.getElementById(id); if (el) el.focus(); });
  }
  function cleanFields(dr) {
    const out = {}; for (const f of tpl(dr.type).fields) out[f.key] = (dr.fields[f.key] || '').trim ? (f.secret || f.type === 'textarea' ? dr.fields[f.key] || '' : (dr.fields[f.key] || '').trim()) : '';
    return out;
  }

  VD.submits['v-save'] = async () => {
    const dr = VD.session.draft; if (!dr) return;
    if (dr.tagInput.trim()) { addTag(dr, dr.tagInput); dr.tagInput = ''; }
    const errs = validate(dr);
    dr.errors = errs;
    if (Object.keys(errs).length) { focusFirstError(errs); VD.render(); VD.toast({ title: '入力内容を確認してください', text: `${Object.keys(errs).length}件の項目に問題があります。`, kind: 'warn', duration: 4000 }); return; }
    if (dr.mode === 'new') {
      const t = VD.now();
      const item = { id: VD.uid(), type: dr.type, title: dr.title.trim(), fields: cleanFields(dr), folderId: dr.folderId, tags: dr.tags.slice(), favorite: false, pinned: false, createdAt: t, updatedAt: t, lastUsedAt: null, customFields: dr.customFields.filter((c) => c.label.trim() || c.value).map((c) => ({ id: c.id, label: c.label.trim(), value: c.value, secret: !!c.secret })), history: [] };
      VD.data.items.push(item);
      VD.audit('追加', item.title);
      await persist('暗号化して保存しました');
      backToList(item.id);
      return;
    }
    openDiff(dr);
  };

  function diffRows(dr) {
    const it = VD.findItem(dr.id), rows = [];
    const add = (label, a, b, secret) => { if ((a || '') !== (b || '')) rows.push(`<tr><th scope="row" style="font-weight:600">${esc(label)}</th><td>${secret ? (a ? '••••••' : '（空）') : esc(a || '（空）')}</td><td>${secret ? '<span class="warn">変更あり</span>' : esc(b || '（空）')}</td></tr>`); };
    add('名称', it.title, dr.title.trim());
    if (it.type !== dr.type) add('種別', VD.typeLabel(it.type), VD.typeLabel(dr.type));
    const nf = cleanFields(dr);
    for (const f of tpl(dr.type).fields) add(f.label, it.fields[f.key], nf[f.key], f.secret);
    add('フォルダ', it.folderId ? VD.folderPath(it.folderId) : 'なし', dr.folderId ? VD.folderPath(dr.folderId) : 'なし');
    add('タグ', (it.tags || []).join(', '), dr.tags.join(', '));
    const cfa = JSON.stringify(it.customFields || []), cfb = JSON.stringify(dr.customFields.filter((c) => c.label.trim() || c.value).map((c) => ({ id: c.id, label: c.label.trim(), value: c.value, secret: !!c.secret })));
    if (cfa !== cfb) rows.push(`<tr><th scope="row" style="font-weight:600">カスタムフィールド</th><td>${(it.customFields || []).length}件</td><td><span class="warn">変更あり</span></td></tr>`);
    return rows;
  }
  function openDiff(dr) {
    const rows = diffRows(dr);
    if (!rows.length) { VD.toast({ title: '変更はありません', duration: 3000 }); backToList(dr.id); return; }
    const hc = VD.data.settings.historyCount;
    VD.modal.open({ wide: true, label: '変更の確認', html: `<h2>変更を保存しますか</h2>
      <div class="scroll-x"><table class="ledger compact" style="margin:12px 0"><caption class="sr-only">変更点</caption><thead><tr><th scope="col">項目</th><th scope="col">変更前</th><th scope="col">変更後</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="sub">変更履歴の保存件数：${hc}件（設定で変更できます）</p>
      <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">編集に戻る</button><button type="button" class="btn btn-primary" data-act="v-save-confirm">保存</button></div>` });
  }
  VD.actions['v-save-confirm'] = async () => {
    const dr = VD.session.draft; if (!dr) return;
    const it = VD.findItem(dr.id); if (!it) return;
    const hc = VD.data.settings.historyCount;
    const nf = cleanFields(dr);
    const hist = (it.history || []).slice();
    if (hc > 0) for (const f of tpl(it.type).fields) if (f.secret && it.fields[f.key] && it.fields[f.key] !== nf[f.key]) hist.unshift({ key: f.key, label: f.label, value: it.fields[f.key], changedAt: VD.now() });
    it.history = hist.slice(0, hc);
    it.type = dr.type; it.title = dr.title.trim(); it.fields = nf; it.folderId = dr.folderId; it.tags = dr.tags.slice();
    it.customFields = dr.customFields.filter((c) => c.label.trim() || c.value).map((c) => ({ id: c.id, label: c.label.trim(), value: c.value, secret: !!c.secret }));
    it.updatedAt = VD.now();
    for (const k of Object.keys(VD.session.revealed)) if (k.startsWith(it.id + ':')) delete VD.session.revealed[k];
    VD.audit('変更', it.title);
    VD.modal.close(true);
    await persist('変更を暗号化して保存しました');
    backToList(it.id);
  };

  /* ---------- ゴミ箱 ---------- */
  VD.session.trashSel = VD.session.trashSel || [];
  const daysLeft = (t) => Math.max(0, Math.ceil((t.deletedAt + VD.data.settings.trashDays * DAY - VD.now()) / DAY));
  VD.views.trash = () => {
    VD.purgeTrash();
    const d = VD.data, sel = VD.session.trashSel = VD.session.trashSel.filter((id) => d.trash.some((t) => t.item.id === id));
    const all = d.trash.length && sel.length === d.trash.length;
    const rows = d.trash.map((t, i) => `<tr${sel.includes(t.item.id) ? ' style="background:var(--surface)"' : ''}>
        <td style="width:40px"><label class="check"><input type="checkbox" data-on-input="v-trash-check" data-id="${t.item.id}"${sel.includes(t.item.id) ? ' checked' : ''}><span class="sr-only">${esc(t.item.title)}を選択</span></label></td>
        <td style="width:48px"><span class="tag muted" aria-hidden="true">${VD.pad2(i + 1)}</span></td>
        <td class="name">${esc(t.item.title)}</td><td class="sub hide-sm">${esc(VD.typeLabel(t.item.type))}</td>
        <td class="sub hide-sm">${esc(VD.fmtDate(t.deletedAt))}</td><td>残り ${daysLeft(t)} 日</td>
        <td class="num"><span class="btns" style="justify-content:flex-end;flex-wrap:nowrap"><button type="button" class="btn btn-sm" data-act="v-trash-restore" data-id="${t.item.id}">${VD.icon('restore')}復元</button><button type="button" class="btn btn-sm btn-danger" data-act="v-trash-purge" data-id="${t.item.id}">完全に削除</button></span></td></tr>`).join('');
    const head = `<div class="page-head"><div class="left"><span class="big-num" aria-hidden="true">${d.trash.length}</span><span style="padding-bottom:6px"><span class="sr-only">${d.trash.length}</span>件 / ゴミ箱</span></div><span class="sub">暗号化したまま${d.settings.trashDays}日間保持します</span></div>`;
    const bulk = sel.length ? `<div class="row-between" style="background:var(--felt);color:var(--on-felt);border-radius:4px;min-height:44px;padding:4px 12px;margin-bottom:12px"><span>${sel.length}件を選択中</span><span class="btns"><button type="button" class="btn btn-sm" style="background:var(--on-felt);color:#172435;border-color:var(--on-felt)" data-act="v-trash-restore-sel">復元</button><button type="button" class="btn-link" style="color:var(--on-felt)" data-act="v-trash-clear">選択を解除</button></span></div>` : '';
    const table = d.trash.length ? `${bulk}<div class="scroll-x" style="margin:0 -32px"><table class="ledger"><caption class="sr-only">ゴミ箱の項目</caption><thead><tr><th scope="col"><label class="check"><input type="checkbox" data-on-input="v-trash-all"${all ? ' checked' : ''}><span class="sr-only">すべて選択</span></label></th><th scope="col">番号札</th><th scope="col">名称</th><th scope="col" class="hide-sm">種別</th><th scope="col" class="hide-sm">削除日</th><th scope="col">残り</th><th scope="col" class="num">操作</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<div class="empty" style="padding:24px 0"><div class="board" aria-hidden="true">${'<span class="hook"></span>'.repeat(6)}</div><h2>ゴミ箱は空です</h2><p class="sub">削除した項目は、ここに${d.settings.trashDays}日間保持されます。</p></div>`;
    return { head, body: `<div class="page-body">${table}<p class="sub" style="margin-top:16px">期限後の削除は、SSDや古いバックアップ上の完全消去を保証しません。</p></div>`, detail: null };
  };
  function restore(ids) {
    const d = VD.data; let n = 0;
    for (const id of ids) {
      const i = d.trash.findIndex((t) => t.item.id === id); if (i < 0) continue;
      const it = d.trash[i].item; d.trash.splice(i, 1);
      if (it.folderId && !d.folders.some((f) => f.id === it.folderId)) it.folderId = null;
      it.updatedAt = VD.now(); d.items.push(it); VD.audit('復元', it.title); n++;
    }
    VD.session.trashSel = VD.session.trashSel.filter((x) => !ids.includes(x));
    return n;
  }
  VD.inputs['v-trash-check'] = (el) => { const s = VD.session.trashSel; const id = el.dataset.id; VD.session.trashSel = el.checked ? [...new Set([...s, id])] : s.filter((x) => x !== id); VD.render(); };
  VD.inputs['v-trash-all'] = (el) => { VD.session.trashSel = el.checked ? VD.data.trash.map((t) => t.item.id) : []; VD.render(); };
  VD.actions['v-trash-clear'] = () => { VD.session.trashSel = []; VD.render(); };
  VD.actions['v-trash-restore'] = async (el) => { const n = restore([el.dataset.id]); VD.render(); if (n) await persist('復元しました'); };
  VD.actions['v-trash-restore-sel'] = async () => { const n = restore(VD.session.trashSel.slice()); VD.render(); if (n) await persist(`${n}件を復元しました`); };
  VD.actions['v-trash-purge'] = (el) => {
    const t = VD.data.trash.find((x) => x.item.id === el.dataset.id); if (!t) return;
    VD.modal.open({ danger: true, label: '完全に削除', html: `<h2>${esc(t.item.title)}を完全に削除しますか</h2><p>この操作は取り消せません。</p><p class="sub">バックアップやスマホの複製には、この項目が残る場合があります。SSD上の完全消去も保証しません。</p>
      <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button><button type="button" class="btn btn-danger-fill" data-act="v-trash-purge-confirm" data-id="${t.item.id}">完全に削除</button></div>` });
  };
  VD.actions['v-trash-purge-confirm'] = async (el) => {
    const d = VD.data, t = d.trash.find((x) => x.item.id === el.dataset.id); if (!t) return;
    d.trash = d.trash.filter((x) => x !== t);
    VD.audit('完全削除', t.item.title);
    VD.modal.close(true); VD.render();
    await persist('完全に削除しました');
  };

  /* ---------- フォルダ ---------- */
  function folderModal(mode, f) {
    const maxParentDepth = 9; // 親の深さ < 9 → 新フォルダは最大10階層
    const exclude = f ? f.id : null;
    const parentOpts = folderOptions(f ? f.parentId : (VD.session.route.section === 'folder' ? VD.session.route.folderId : null), exclude, maxParentDepth);
    VD.modal.open({ label: mode === 'add' ? 'フォルダを追加' : 'フォルダ名を変更', html: `<h2>${mode === 'add' ? 'フォルダを追加' : 'フォルダ名を変更'}</h2>
      <form data-submit="v-folder-save" novalidate data-mode="${mode}" data-id="${f ? f.id : ''}">
        <div class="field"><label for="v-fn">フォルダ名</label><input class="input" id="v-fn" value="${esc(f ? f.name : '')}" maxlength="128" autocomplete="off"><span class="err" id="v-fn-err" hidden></span></div>
        ${mode === 'add' ? `<div class="field"><label for="v-fp">親フォルダ</label><select class="input" id="v-fp"><option value="">なし（最上位）</option>${parentOpts}</select><span class="hint">フォルダは最大10階層まで作れます</span></div>` : ''}
        <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button><button type="submit" class="btn btn-primary">${mode === 'add' ? '追加' : '変更'}</button></div>
      </form>` });
  }
  VD.actions['folder-add'] = () => folderModal('add');
  VD.actions['v-folder-rename'] = (el) => { const f = VD.data.folders.find((x) => x.id === el.dataset.id); if (f) folderModal('rename', f); };
  VD.submits['v-folder-save'] = async (form) => {
    const name = form.querySelector('#v-fn').value.trim();
    const err = form.querySelector('#v-fn-err'), inp = form.querySelector('#v-fn');
    const fail = (m) => { err.textContent = '! ' + m; err.hidden = false; inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', 'v-fn-err'); inp.focus(); };
    if (!name) return fail('フォルダ名を入力してください');
    if (form.dataset.mode === 'add') {
      const parentId = form.querySelector('#v-fp').value || null;
      if (parentId && folderDepth(parentId) >= 10) return fail('これ以上深い階層は作れません');
      if (VD.data.folders.some((f) => (f.parentId || null) === parentId && f.name === name)) return fail('同じ場所に同じ名前のフォルダがあります');
      const f = { id: VD.uid(), name, parentId };
      VD.data.folders.push(f);
      VD.audit('追加', 'フォルダ：' + name);
      VD.modal.close(true);
      VD.go({ name: 'list', section: 'folder', folderId: f.id });
      await persist('フォルダを追加しました');
    } else {
      const f = VD.data.folders.find((x) => x.id === form.dataset.id); if (!f) return;
      if (VD.data.folders.some((x) => x !== f && (x.parentId || null) === (f.parentId || null) && x.name === name)) return fail('同じ場所に同じ名前のフォルダがあります');
      f.name = name; VD.audit('変更', 'フォルダ：' + name);
      VD.modal.close(true); VD.render();
      await persist('フォルダ名を変更しました');
    }
  };
  VD.actions['v-folder-delete'] = (el) => {
    const f = VD.data.folders.find((x) => x.id === el.dataset.id); if (!f) return;
    const ids = descendants(f.id), n = VD.data.items.filter((i) => ids.includes(i.folderId)).length, subs = ids.length - 1;
    VD.modal.open({ danger: true, label: 'フォルダの削除', html: `<h2>${esc(f.name)}を削除しますか</h2>
      ${subs ? `<p>サブフォルダ${subs}件も削除します。</p>` : ''}${n ? `<p>中の項目${n}件はフォルダなしになります。項目そのものは削除されません。</p>` : '<p>このフォルダに項目はありません。</p>'}
      <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button><button type="button" class="btn btn-danger-fill" data-act="v-folder-delete-confirm" data-id="${f.id}">削除</button></div>` });
  };
  VD.actions['v-folder-delete-confirm'] = async (el) => {
    const d = VD.data, f = d.folders.find((x) => x.id === el.dataset.id); if (!f) return;
    const ids = descendants(f.id);
    d.items.forEach((i) => { if (ids.includes(i.folderId)) i.folderId = null; });
    d.trash.forEach((t) => { if (ids.includes(t.item.folderId)) t.item.folderId = null; });
    d.folders = d.folders.filter((x) => !ids.includes(x.id));
    VD.audit('削除', 'フォルダ：' + f.name);
    VD.modal.close(true);
    VD.go({ name: 'list', section: 'all' });
    await persist('フォルダを削除しました');
  };
})();
