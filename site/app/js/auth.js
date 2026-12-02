/* VaultDesk デモ — 認証まわり（初回画面・初期設定・ロック解除・復旧） */
(function () {
  'use strict';
  const VD = window.VD;
  const esc = VD.esc;
  const DEMO_PW = 'sample-vault-demo-2026';

  /* ---------- 共通部品 ---------- */
  const brandTop = () => `<div class="top"><span class="brand">VaultDesk</span><span class="offline">${VD.icon('offline')}OFFLINE</span></div>`;
  const hooksBoard = (tags) => `<div class="board" aria-hidden="true">${Array.from({ length: 6 }, (_, i) => `<div class="hook">${tags && tags[i] ? `<span class="tag tag-md" style="order:2">${esc(tags[i])}</span>` : ''}</div>`).join('')}</div>`;
  const meter = (pw) => {
    const s = VD.strength(pw);
    const on = s.level < 0 ? 0 : Math.max(1, Math.min(4, s.level));
    const cls = s.level < 0 ? '' : s.level <= 1 ? ' bad' : s.level >= 3 ? ' good' : '';
    return `<div class="meter${cls}" aria-hidden="true">${[1, 2, 3, 4].map((i) => `<span class="${i <= on ? 'on' : ''}"></span>`).join('')}</div>
      <div class="sub" style="margin-top:6px">強度：${esc(s.label)}${s.bits ? `（推定 約${s.bits}ビット）` : ''}${s.issues.length ? ' · ' + esc(s.issues.join('・')) : ''}</div>`;
  };
  const errLine = (id, msg) => (msg ? `<div class="err" id="${id}" role="alert">${VD.icon('alert')} ${esc(msg)}</div>` : '');
  const pwField = (id, label, err, extra) => `
    <div class="field"><label for="${id}">${esc(label)}</label>
      <input class="input" id="${id}" type="password" autocomplete="off" maxlength="128" ${err ? `aria-invalid="true" aria-describedby="${id}-err"` : ''} ${extra || ''}>
      ${errLine(id + '-err', err)}</div>`;
  const checkPw = (pw, pw2) => {
    if (pw.length < 20) return ['マスターパスワードは20文字以上にしてください', null];
    if (pw.length > 128) return ['マスターパスワードは128文字以内にしてください', null];
    if (pw !== pw2) return [null, '確認用のパスワードが一致しません'];
    return [null, null];
  };

  /* ---------- 解錠後の共通処理 ---------- */
  VD.enterMain = async () => {
    const pend = (VD.vault.pendingAudit || []).splice(0);
    VD.data.audit = pend.concat(VD.data.audit || []);
    VD.audit('ログイン');
    VD.purgeTrash();
    VD.session.demoBusy = false;
    VD.session.keyTouch = null;
    VD.idle.start();
    VD.session.screen = 'main';
    VD.session.route = { name: 'list', section: 'all' };
    VD.session.selectedId = null; VD.session.detailOpen = false;
    stopCountdown();
    await VD.save();
    VD.render();
    const m = document.getElementById('main'); if (m) m.focus();
  };

  /* ---------- 初回画面 ---------- */
  VD.screens.welcome = () => {
    const busy = VD.session.demoBusy;
    return `<div class="split">
      <div class="split-art">${brandTop()}${hooksBoard(['01', '02', '03', '04', '05', '06'])}<div class="art-num" aria-hidden="true">00</div></div>
      <main class="split-main" id="main" tabindex="-1">
        <h1>VaultDesk</h1>
        <p class="sub" style="margin:12px 0 32px">本人専用の暗号化保管庫（操作デモ）</p>
        <div class="form-col stack">
          <button type="button" class="btn btn-primary btn-lg btn-block" data-act="auth-sample" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? '鍵を導出しています…' : 'サンプル保管庫で試す'}</button>
          <button type="button" class="btn btn-lg btn-block" data-act="auth-start-setup" ${busy ? 'disabled' : ''}>初期設定から始める</button>
        </div>
        <ul class="sub" style="margin:32px 0 0;padding-left:18px;max-width:560px">
          <li>デモでは Argon2id の代わりにブラウザ標準の PBKDF2-SHA-256（600,000回）を使います</li>
          <li>物理キーは画面上のボタンで代用します</li>
          <li>データはこのページのメモリ上だけにあり、閉じると消えます</li>
        </ul>
      </main></div>`;
  };
  VD.actions['auth-sample'] = async () => {
    if (VD.session.demoBusy) return;
    VD.session.demoBusy = true; VD.render();
    try {
      await VD.crypto.createVault(DEMO_PW);
      await VD.crypto.registerKey('primary');
      await VD.crypto.registerKey('backup');
      const rk = await VD.crypto.issueRecoveryKey();
      VD.seed();
      VD.crypto.finishSetup();
      VD.audit('保管庫作成', 'サンプル保管庫');
      await VD.save();
      VD.crypto.wipeSession(); VD.data = null;
      VD.session.demoHint = { password: DEMO_PW, recoveryKey: rk };
      VD.session.lockReason = null;
      unlockState = { err: null, busy: false };
    } finally { VD.session.demoBusy = false; }
    VD.show('unlock');
  };
  VD.actions['auth-start-setup'] = () => { setup = { step: 1, err: {}, rk: null, hidden: false, rkErr: null, confirmed: [false, false] }; VD.show('setup'); };
  VD.actions['auth-to-welcome'] = () => { VD.vault = VD.vault && VD.vault.keys.length ? VD.vault : null; VD.show('welcome'); };

  /* ---------- 初期設定 ---------- */
  let setup = { step: 1, err: {}, rk: null, hidden: false, rkErr: null, confirmed: [false, false] };
  const stepsBar = (cur) => {
    const names = ['保管庫を作成', '物理キーを登録', '復旧キーを保管'];
    return `<ol class="steps" aria-label="初期設定の進行" style="list-style:none;padding:0">${names.map((n, i) => {
      const k = i + 1, done = k < cur;
      return `<li class="step"${k === cur ? ' aria-current="step"' : ''}><span class="tag${k > cur ? ' muted' : ''}">0${k}</span>${done ? `<span class="okc">${VD.icon('check')}</span>` : ''}<span>${esc(n)}${done ? '<span class="sr-only">（完了）</span>' : ''}</span></li>`;
    }).join('')}</ol>`;
  };
  const setupArt = (step) => {
    let pic = '';
    if (step === 1) pic = hooksBoard([]);
    if (step === 2) pic = `<div aria-hidden="true" style="display:flex;gap:40px;justify-content:center;padding-top:24px">${['主キー', '予備キー'].map((n, i) => {
      const k = VD.vault && VD.vault.keys.find((x) => x.role === (i ? 'backup' : 'primary'));
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:12px;opacity:${k ? 1 : 0.45}">
        <div style="display:flex;align-items:center"><span style="width:64px;height:64px;border-radius:50%;background:radial-gradient(circle,var(--felt) 0 22%,var(--brass-hi) 23% 30%,var(--brass) 31%);box-shadow:0 3px 0 rgba(0,0,0,.3)"></span><span style="width:70px;height:14px;background:var(--brass);margin-left:-4px"></span><span style="width:10px;height:22px;background:var(--brass);margin-left:-26px;margin-top:20px"></span></div>
        <span>${n}${k ? '（登録済み）' : ''}</span></div>`;
    }).join('')}</div>`;
    if (step === 3) pic = `<div aria-hidden="true" style="position:relative;width:min(320px,80%);height:200px;margin:24px auto 0;background:#FBF7EC;border-radius:6px;box-shadow:0 6px 0 rgba(0,0,0,.3);overflow:hidden">
        <div style="position:absolute;inset:0;background:linear-gradient(to bottom right,transparent 49.5%,#E6DFCF 50%) left/50% 100% no-repeat,linear-gradient(to bottom left,transparent 49.5%,#E6DFCF 50%) right/50% 100% no-repeat"></div>
        <div style="position:absolute;left:0;right:0;top:0;height:110px;background:#EFE8D8;clip-path:polygon(0 0,100% 0,50% 100%)"></div>
        <div style="position:absolute;left:50%;top:84px;width:56px;height:56px;margin-left:-28px;border-radius:50%;background:radial-gradient(circle,#C9563E 0 45%,#B5412B 46%);box-shadow:0 2px 0 rgba(0,0,0,.25)"></div></div>`;
    return `<div class="split-art">${brandTop()}${pic}<div class="art-num" aria-hidden="true">0${step}</div></div>`;
  };
  VD.screens.setup = () => {
    const s = setup, e = s.err;
    let body = '';
    if (s.step === 1) {
      body = `<h1>保管庫を作成</h1>
        <p class="sub" style="margin:12px 0 28px">マスターパスワードを決めます。物理キーと組み合わせて保管庫の鍵を作ります。</p>
        <form class="form-col" data-submit="auth-setup1" novalidate>
          ${pwField('su-pw', 'マスターパスワード（20〜128文字）', e.pw, 'data-on-input="auth-meter" autofocus')}
          ${pwField('su-pw2', 'マスターパスワード（確認）', e.pw2)}
          <div id="su-meter" aria-live="polite">${meter('')}</div>
          <ul class="sub" style="padding-left:18px;margin:16px 0 24px">
            <li>推測しにくい長いパスフレーズを推奨します</li>
            <li>パスワードはどこにも保存されません。忘れた場合は復旧キーと物理キーでのみ復旧できます</li></ul>
          <div class="btns"><button type="button" class="btn" data-act="auth-to-welcome">戻る</button>
            <button type="submit" class="btn btn-primary" ${s.busy ? 'disabled aria-busy="true"' : ''}>${s.busy ? '鍵を導出しています…' : '次へ：物理キーを登録'}</button></div>
        </form>`;
    } else if (s.step === 2) {
      const card = (role, name, note) => {
        const k = VD.vault.keys.find((x) => x.role === role);
        return `<div class="card stack" style="${!k ? 'box-shadow:inset 0 0 0 2px var(--brass)' : ''}">
          <div class="row-between"><strong>${name}</strong><span class="key-state"><span class="dot ${k ? 'ok' : 'wait'}" aria-hidden="true"></span>${k ? '登録済み' : '未登録'}</span></div>
          <div class="sub">${note}</div>
          ${k ? `<div class="sub">登録日時：${esc(VD.fmtDate(k.registeredAt))}</div>` : `<ol class="sub" style="margin:0;padding-left:18px"><li>キーを挿入</li><li>PINを入力</li><li>キーにタッチ</li></ol>
          <div><button type="button" class="btn" data-act="auth-register" data-role="${role}" ${s.busy ? 'disabled' : ''}>${VD.icon('key')} 登録する（タッチ）</button></div>`}</div>`;
      };
      body = `<h1>物理キーを登録</h1>
        <p class="sub" style="margin:12px 0 28px">PINとタッチを要求する FIDO2 対応キーを使います（デモでは模擬）。</p>
        <div class="form-col stack">
          ${card('primary', '主キー', '必須。普段使うキーです')}
          ${card('backup', '予備キー', '推奨。主キーと別の場所に保管します')}
          ${errLine('su-key-err', e.key)}
          <div class="btns" style="margin-top:12px"><button type="button" class="btn btn-primary" data-act="auth-setup2-next">次へ：復旧キーを保管</button></div>
        </div>`;
    } else {
      const rk = s.rk || '';
      body = `<h1>復旧キーを保管</h1>
        <p class="sub" style="margin:12px 0 20px">マスターパスワードを忘れたときに、登録済みの物理キーと組み合わせて使います。</p>
        <form class="form-col" data-submit="auth-setup3" novalidate>
          <div class="label" id="rk-label">復旧キー</div>
          <div class="code" aria-labelledby="rk-label" style="margin:8px 0 10px">${s.hidden ? '••••••••-••••••••-••••••••-••••••••-••••••••-••••••••-••••••••-••••••••' : esc(rk)}</div>
          <div class="btns" style="margin-bottom:16px"><button type="button" class="btn btn-sm" data-act="auth-print">印刷する</button>
            <button type="button" class="btn btn-sm" data-act="auth-rk-toggle" aria-pressed="${s.hidden}">${s.hidden ? '表示する' : '表示を隠す'}</button></div>
          <label class="check"><input type="checkbox" id="su-c1" ${s.confirmed[0] ? 'checked' : ''}>オフラインの安全な場所に保管した</label>
          <label class="check"><input type="checkbox" id="su-c2" ${s.confirmed[1] ? 'checked' : ''}>主キー・予備キー・復旧キーを分けて保管した</label>
          ${errLine('su-c-err', e.check)}
          <div class="field" style="margin-top:12px"><label for="su-rk8">確認のため、復旧キーの最初の8文字を入力</label>
            <input class="input" id="su-rk8" autocomplete="off" maxlength="8" style="max-width:220px" ${e.rk8 ? 'aria-invalid="true" aria-describedby="su-rk8-err"' : ''}>${errLine('su-rk8-err', e.rk8)}</div>
          <div class="alert" style="margin:8px 0 24px">${VD.icon('alert')} 両方の物理キーを紛失すると、復旧キーがあっても復号できません</div>
          <div class="btns"><button type="button" class="btn" data-act="auth-setup-back2">戻る</button><button type="submit" class="btn btn-primary">保管庫の作成を完了</button></div>
        </form>`;
    }
    return `<div class="split">${setupArt(s.step)}<main class="split-main" id="main" tabindex="-1">${stepsBar(s.step)}${body}</main></div>`;
  };
  VD.inputs['auth-meter'] = (el) => { const m = document.getElementById('su-meter') || document.getElementById('rc-meter'); if (m) m.innerHTML = meter(el.value); };
  VD.submits['auth-setup1'] = async (form) => {
    if (setup.busy) return;
    const pw = form.querySelector('#su-pw').value, pw2 = form.querySelector('#su-pw2').value;
    const [e1, e2] = checkPw(pw, pw2);
    setup.err = { pw: e1, pw2: e2 };
    if (e1 || e2) { VD.render(); const f = document.getElementById(e1 ? 'su-pw' : 'su-pw2'); if (f) f.focus(); return; }
    setup.busy = true; VD.render();
    await VD.crypto.createVault(pw);
    setup.busy = false; setup.step = 2; setup.err = {};
    VD.render(); const m = document.getElementById('main'); if (m) m.focus();
  };
  VD.actions['auth-register'] = async (el) => {
    const role = el.dataset.role;
    if (setup.busy || VD.vault.keys.some((k) => k.role === role)) return;
    setup.busy = true; VD.render();
    await VD.crypto.registerKey(role);
    setup.busy = false; setup.err = {};
    VD.render();
  };
  const goStep3 = async () => {
    setup.rk = await VD.crypto.issueRecoveryKey();
    setup.step = 3; setup.err = {}; setup.hidden = false; setup.confirmed = [false, false];
    VD.render(); const m = document.getElementById('main'); if (m) m.focus();
  };
  VD.actions['auth-setup2-next'] = async () => {
    const has = (r) => VD.vault.keys.some((k) => k.role === r);
    if (!has('primary')) { setup.err = { key: '主キーを登録してください' }; VD.render(); return; }
    if (!has('backup')) {
      VD.modal.open({ label: '予備キーなしで進む', html: `<h2>予備キーなしで進みますか</h2>
        <p>予備キーが無いと、主キーを紛失したとき復号できません。</p>
        <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">予備キーを登録する</button><button type="button" class="btn btn-primary" data-act="auth-skip-backup">予備キーなしで進む</button></div>` });
      return;
    }
    await goStep3();
  };
  VD.actions['auth-skip-backup'] = async () => { VD.modal.close(true); await goStep3(); };
  VD.actions['auth-setup-back2'] = () => { setup.step = 2; setup.rk = null; setup.err = {}; VD.render(); };
  VD.actions['auth-print'] = () => window.print();
  VD.actions['auth-rk-toggle'] = () => {
    setup.confirmed = [!!(document.getElementById('su-c1') || {}).checked, !!(document.getElementById('su-c2') || {}).checked];
    setup.hidden = !setup.hidden; VD.render();
  };
  VD.submits['auth-setup3'] = async (form) => {
    const c1 = form.querySelector('#su-c1').checked, c2 = form.querySelector('#su-c2').checked;
    const r8 = form.querySelector('#su-rk8').value.trim().toUpperCase();
    setup.confirmed = [c1, c2];
    setup.err = {};
    if (!c1 || !c2) setup.err.check = '保管したことを2つとも確認してください';
    if (r8 !== (setup.rk || '').slice(0, 8)) setup.err.rk8 = '復旧キーの最初の8文字と一致しません';
    if (setup.err.check || setup.err.rk8) { VD.render(); return; }
    VD.crypto.finishSetup();
    setup.rk = null; // 復旧キー文字列をメモリ上の変数から消す
    setup = { step: 1, err: {}, rk: null, hidden: false, rkErr: null, confirmed: [false, false] };
    VD.session.demoHint = null;
    VD.audit('保管庫作成');
    await VD.enterMain();
  };

  /* ---------- ロック解除 ---------- */
  let unlockState = { err: null, busy: false };
  let cdTimer = null;
  function stopCountdown() { clearInterval(cdTimer); cdTimer = null; }
  function startCountdown() {
    stopCountdown();
    cdTimer = setInterval(() => {
      if (!['unlock', 'recover'].includes(VD.session.screen) || VD.data) { stopCountdown(); return; }
      const left = VD.backoff.remaining();
      const el = document.getElementById('backoff-left');
      if (left <= 0) { stopCountdown(); VD.render(); return; }
      if (el) el.textContent = `次の試行まで ${Math.ceil(left / 1000)}秒`;
    }, 1000);
  }
  const backoffNote = () => {
    const left = VD.backoff.remaining();
    if (left > 0) VD.after.push(startCountdown);
    return `<div class="sub" style="margin-top:20px">
      ${left > 0 ? `<p class="warn" id="backoff-left" role="status" style="margin:0 0 6px">次の試行まで ${Math.ceil(left / 1000)}秒</p>` : ''}
      ${VD.vault && VD.vault.failCount ? `<p style="margin:0 0 6px">連続した失敗：${VD.vault.failCount}回</p>` : ''}
      <p style="margin:0">3回目の失敗から待機時間が延びます（5秒〜最長30分）。この制限はファイルを直接攻撃された場合の防御にはなりません。</p></div>`;
  };
  const demoNotice = () => {
    const h = VD.session.demoHint;
    if (!h) return '';
    return `<div class="notice" style="margin:0 0 24px;max-width:560px"><strong>デモ用</strong><br>${h.password ? `マスターパスワード：<code>${esc(h.password)}</code><br>` : 'マスターパスワード：復旧時に設定したもの<br>'}復旧キー：<code style="word-break:break-all">${esc(h.recoveryKey)}</code></div>`;
  };
  VD.screens.unlock = () => {
    if (!VD.vault) return VD.screens.welcome();
    const st = unlockState, waiting = VD.backoff.remaining() > 0, dis = waiting || st.busy;
    return `<div class="split">
      <div class="split-art">${brandTop()}${hooksBoard(['01', '02', '03', '04', '05', '06'])}
        <div style="margin-top:auto"><div class="serif" style="font-size:40px;font-weight:600;line-height:1.1">ロック中</div>
          ${VD.session.lockReason ? `<div style="margin-top:8px;color:var(--on-felt-sub)">最終ロック理由：${esc(VD.session.lockReason)}</div>` : ''}</div></div>
      <main class="split-main" id="main" tabindex="-1">
        <h1>ロック解除</h1>
        <p class="sub" style="margin:12px 0 24px">保管庫はロックされています</p>
        ${demoNotice()}
        <form class="form-col" data-submit="auth-unlock" novalidate>
          <fieldset style="border:0;padding:0;margin:0" ${dis ? 'disabled' : ''}>
          ${pwField('ul-pw', 'マスターパスワード', null, 'autofocus')}
          ${VD.keyPad('unlock')}
          <table class="ledger compact" style="margin:16px 0"><caption class="sr-only">解除の手順</caption><tbody>
            ${['パスワードを入力する', '物理キーを挿入し、PINを入力する', 'キーにタッチする'].map((t, i) => `<tr><td style="padding-left:0;width:56px" class="serif"><strong style="font-size:20px">0${i + 1}</strong></td><td style="padding-right:0">${t}</td></tr>`).join('')}
          </tbody></table>
          ${st.err ? `<p class="warn" role="alert">${VD.icon('alert')} ${esc(st.err)}</p>` : ''}
          <div class="btns" style="margin-top:8px"><button type="submit" class="btn btn-primary btn-lg" style="min-width:180px" ${st.busy ? 'aria-busy="true"' : ''}>${st.busy ? '確認しています…' : '解除'}</button>
            <button type="button" class="btn-link" data-act="auth-to-recover">復旧キーを使う</button></div>
          </fieldset>
        </form>
        ${backoffNote()}
      </main></div>`;
  };
  VD.submits['auth-unlock'] = async (form) => {
    if (unlockState.busy || VD.backoff.remaining() > 0) return;
    const pw = form.querySelector('#ul-pw').value;
    const keyId = VD.touchedKey('unlock');
    if (!pw) { unlockState.err = 'マスターパスワードを入力してください'; VD.render(); return; }
    if (!keyId) { unlockState.err = '物理キーにタッチしてください'; VD.render(); return; }
    unlockState = { err: null, busy: true }; VD.render();
    let ok = false;
    try { ok = keyId !== 'unknown' && (await VD.crypto.unlock(pw, keyId)); }
    catch (e) { unlockState = { err: e && e.message === 'integrity' ? '保管庫の整合性を確認できませんでした' : '解除できませんでした', busy: false }; VD.session.keyTouch = null; VD.render(); return; }
    if (!ok) {
      VD.backoff.fail(); VD.audit('ログイン', '', '失敗');
      unlockState = { err: 'マスターパスワードまたは物理キーが正しくありません', busy: false };
      VD.session.keyTouch = null; VD.render(); return;
    }
    VD.backoff.reset();
    unlockState = { err: null, busy: false };
    VD.session.lockReason = null;
    await VD.enterMain();
  };
  VD.actions['auth-to-recover'] = () => { recover = { err: {}, busy: false, newRk: null }; VD.session.keyTouch = null; VD.show('recover'); };

  /* ---------- 復旧 ---------- */
  let recover = { err: {}, busy: false, newRk: null };
  VD.screens.recover = () => {
    const r = recover, e = r.err;
    if (r.newRk) {
      return `<div class="split">${setupArt(3)}<main class="split-main" id="main" tabindex="-1">
        <h1>新しい復旧キー</h1>
        <p class="sub" style="margin:12px 0 20px">新しい復旧キーを保管してください。古い復旧キーは使えなくなりました。</p>
        <form class="form-col" data-submit="auth-recover-done" novalidate>
          <div class="code" style="margin-bottom:16px">${esc(r.newRk)}</div>
          <label class="check"><input type="checkbox" id="rc-saved">新しい復旧キーをオフラインの安全な場所に保管した</label>
          ${errLine('rc-saved-err', e.saved)}
          <div class="btns" style="margin-top:20px"><button type="submit" class="btn btn-primary">保管庫を開く</button></div>
        </form></main></div>`;
    }
    const waiting = VD.backoff.remaining() > 0, dis = waiting || r.busy;
    return `<div class="split">${setupArt(3)}<main class="split-main" id="main" tabindex="-1">
      <h1>復旧キーで復旧</h1>
      <p class="sub" style="margin:12px 0 24px">復旧キーと登録済みの物理キーで、新しいマスターパスワードを設定します。</p>
      ${demoNotice()}
      <form class="form-col" data-submit="auth-recover" novalidate>
        <fieldset style="border:0;padding:0;margin:0" ${dis ? 'disabled' : ''}>
        <div class="field"><label for="rc-key">復旧キー</label>
          <input class="input" id="rc-key" autocomplete="off" placeholder="XXXXXXXX-XXXXXXXX-…" spellcheck="false" ${e.key ? 'aria-invalid="true" aria-describedby="rc-key-err"' : ''} autofocus>${errLine('rc-key-err', e.key)}</div>
        ${VD.keyPad('recover')}
        <div style="height:16px"></div>
        ${pwField('rc-pw', '新しいマスターパスワード（20〜128文字）', e.pw, 'data-on-input="auth-meter"')}
        ${pwField('rc-pw2', '新しいマスターパスワード（確認）', e.pw2)}
        <div id="rc-meter" aria-live="polite">${meter('')}</div>
        ${e.form ? `<p class="warn" role="alert">${VD.icon('alert')} ${esc(e.form)}</p>` : ''}
        <div class="btns" style="margin-top:20px"><button type="button" class="btn" data-act="auth-back-unlock">戻る</button>
          <button type="submit" class="btn btn-primary" ${r.busy ? 'aria-busy="true"' : ''}>${r.busy ? '復旧しています…' : '復旧する'}</button></div>
        </fieldset>
      </form>
      ${backoffNote()}
      </main></div>`;
  };
  VD.actions['auth-back-unlock'] = () => { unlockState = { err: null, busy: false }; VD.session.keyTouch = null; VD.show('unlock'); };
  VD.submits['auth-recover'] = async (form) => {
    if (recover.busy || VD.backoff.remaining() > 0) return;
    const key = form.querySelector('#rc-key').value, pw = form.querySelector('#rc-pw').value, pw2 = form.querySelector('#rc-pw2').value;
    const keyId = VD.touchedKey('recover');
    const err = {};
    if (!VD.parseRecoveryKey(key)) err.key = '復旧キーの形式が正しくありません（英数字64文字、8文字ごとに区切り）';
    const [e1, e2] = checkPw(pw, pw2); if (e1) err.pw = e1; if (e2) err.pw2 = e2;
    if (!keyId) err.form = '物理キーにタッチしてください';
    if (Object.keys(err).length) { recover.err = err; VD.render(); return; }
    recover = { err: {}, busy: true, newRk: null }; VD.render();
    let res;
    if (keyId === 'unknown') res = { ok: false, reason: 'auth' };
    else res = await VD.crypto.recover(key, keyId, pw);
    if (!res.ok) {
      const msg = res.reason === 'format' ? '復旧キーの形式が正しくありません' : res.reason === 'integrity' ? '保管庫の整合性を確認できませんでした' : '復旧キーまたは物理キーが正しくありません';
      if (res.reason === 'auth') { VD.backoff.fail(); VD.audit('復旧', '', '失敗'); }
      recover = { err: { form: msg }, busy: false, newRk: null };
      VD.session.keyTouch = null; VD.render(); return;
    }
    VD.backoff.reset();
    VD.audit('復旧', 'マスターパスワードを再設定');
    if (VD.session.demoHint) VD.session.demoHint = { password: null, recoveryKey: res.recoveryKey };
    recover = { err: {}, busy: false, newRk: res.recoveryKey };
    VD.render(); const m = document.getElementById('main'); if (m) m.focus();
  };
  VD.submits['auth-recover-done'] = async (form) => {
    if (!form.querySelector('#rc-saved').checked) { recover.err = { saved: '保管したことを確認してください' }; VD.render(); return; }
    recover = { err: {}, busy: false, newRk: null };
    VD.session.lockReason = null;
    await VD.enterMain();
  };
})();
