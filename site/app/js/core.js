/* VaultDesk デモ — 共通基盤（状態・暗号・描画・自動ロック・再認証・クリップボード）
 * すべてメモリ上で動作し、ブラウザのストレージや外部通信は使わない。 */
(function () {
  'use strict';
  const VD = (window.VD = {});
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const subtle = crypto.subtle;

  /* ---------- ユーティリティ ---------- */
  VD.esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  VD.uid = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  VD.now = () => Date.now();
  VD.fmtDate = (t) => {
    if (!t) return '—';
    const d = new Date(t), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  VD.fmtDay = (t) => {
    if (!t) return '—';
    const d = new Date(t), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
  };
  VD.pad2 = (n) => String(n).padStart(2, '0');
  VD.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  VD.b64 = b64; VD.unb64 = unb64;
  const concat = (...arrs) => { const n = arrs.reduce((a, b) => a + b.length, 0); const o = new Uint8Array(n); let i = 0; for (const a of arrs) { o.set(a, i); i += a.length; } return o; };
  const wipe = (u8) => { if (u8 && u8.fill) u8.fill(0); };

  /* 偏りのない乱数（棄却サンプリング） */
  VD.randInt = (n) => {
    if (n <= 0 || n > 0x100000000) throw new Error('range');
    const limit = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    for (;;) { crypto.getRandomValues(buf); if (buf[0] < limit) return buf[0] % n; }
  };

  /* ---------- アイコン（線画・currentColor） ---------- */
  const P = {
    check: '<path d="M3 8.5l3.2 3.2L13 5"/>',
    alert: '<circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4.2M8 11.2v.3"/>',
    lock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>',
    key: '<circle cx="5" cy="8" r="3"/><path d="M8 8h6M12 8v2.5M10 8v2"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>',
    star: '<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>',
    pin: '<path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14"/>',
    clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    folder: '<path d="M2 4.5h4l1.5 1.5H14v7H2z"/>',
    trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
    gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>',
    eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
    eyeoff: '<path d="M2 2l12 12M6.6 6.6a2 2 0 0 0 2.8 2.8M4.2 4.6C2.6 5.8 1.5 8 1.5 8S4 12.5 8 12.5c1.3 0 2.4-.4 3.4-1M7 3.6c.3-.1.7-.1 1-.1 4 0 6.5 4.5 6.5 4.5s-.6 1.1-1.7 2.3"/>',
    right: '<path d="M6 3.5L10.5 8 6 12.5"/>',
    left: '<path d="M10 3.5L5.5 8 10 12.5"/>',
    down: '<path d="M3.5 6L8 10.5 12.5 6"/>',
    x: '<path d="M4 4l8 8M12 4l-8 8"/>',
    menu: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
    shield: '<path d="M8 1.8l5 2v4c0 3.2-2.2 5.3-5 6.4-2.8-1.1-5-3.2-5-6.4v-4z"/>',
    download: '<path d="M8 2.5v8M4.5 7L8 10.5 11.5 7M3 13.5h10"/>',
    upload: '<path d="M8 10.5v-8M4.5 6L8 2.5 11.5 6M3 13.5h10"/>',
    refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v3h-3"/>',
    offline: '<circle cx="8" cy="8" r="5.5"/><path d="M4 12L12 4"/>',
    edit: '<path d="M10.5 2.5l3 3L6 13H3v-3z"/>',
    restore: '<path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v3h3"/>',
    list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.5M2.5 8h.5M2.5 12h.5"/>',
    dice: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 5.5h.1M10.5 10.5h.1M8 8h.1M10.5 5.5h.1M5.5 10.5h.1"/>',
    log: '<path d="M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2.5"/>',
  };
  VD.icon = (name, label) => `<svg class="icon" viewBox="0 0 16 16" ${label ? `role="img" aria-label="${VD.esc(label)}"` : 'aria-hidden="true"'}>${P[name] || ''}</svg>`;

  /* ---------- テンプレート（保存対象） ---------- */
  VD.templates = {
    login: { label: 'Web・メール', fields: [
      { key: 'url', label: 'URL', type: 'url' }, { key: 'username', label: 'ID' }, { key: 'email', label: 'メールアドレス', type: 'email' },
      { key: 'password', label: 'パスワード', secret: true, gen: true }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    card: { label: 'カード', fields: [
      { key: 'number', label: 'カード番号', secret: true }, { key: 'holder', label: '名義' }, { key: 'expiry', label: '有効期限', placeholder: 'MM/YY' },
      { key: 'notes', label: 'メモ', type: 'textarea' }] },
    bank: { label: '金融', fields: [
      { key: 'institution', label: '金融機関' }, { key: 'account', label: '口座情報', secret: true }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    wifi: { label: 'Wi-Fi', fields: [
      { key: 'ssid', label: 'SSID' }, { key: 'password', label: 'パスワード', secret: true, gen: true },
      { key: 'security', label: '暗号方式', type: 'select', options: ['WPA3', 'WPA2', 'WPA2/WPA3', 'WEP', 'なし'] }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    api: { label: 'API・クラウド', fields: [
      { key: 'service', label: 'サービス名' }, { key: 'keyId', label: 'キーID' }, { key: 'secret', label: '秘密値', secret: true, gen: true },
      { key: 'expiresAt', label: '有効期限', type: 'date' }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    license: { label: 'ライセンス', fields: [{ key: 'product', label: '製品' }, { key: 'licenseKey', label: 'ライセンスキー', secret: true }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    question: { label: '秘密の質問', fields: [{ key: 'url', label: 'URL', type: 'url' }, { key: 'question', label: '質問' }, { key: 'answer', label: '回答', secret: true }] },
    server: { label: 'サーバー', fields: [{ key: 'host', label: '接続先' }, { key: 'user', label: 'ユーザー' }, { key: 'credential', label: '認証情報', secret: true, gen: true }, { key: 'notes', label: 'メモ', type: 'textarea' }] },
    note: { label: '機密メモ', fields: [{ key: 'body', label: '本文', secret: true, type: 'textarea' }] },
    custom: { label: 'カスタム', fields: [{ key: 'notes', label: 'メモ', type: 'textarea' }] },
  };
  VD.typeLabel = (t) => (VD.templates[t] || VD.templates.custom).label;
  /* 診断対象となる主な秘密値 */
  VD.primarySecret = (item) => {
    const t = VD.templates[item.type] || VD.templates.custom;
    const f = t.fields.find((x) => x.gen) || t.fields.find((x) => x.secret);
    return f ? (item.fields[f.key] || '') : '';
  };

  /* ---------- パスワード強度 ---------- */
  const COMMON = ['password', 'password1', 'password123', '123456', '12345678', '123456789', 'qwerty', 'qwerty123', 'letmein', 'admin', 'welcome', 'iloveyou', 'monkey', 'dragon', 'abc123', '111111', 'sunshine', 'princess', 'football', 'baseball', 'master', 'shadow', 'superman', 'trustno1', 'passw0rd', 'p@ssw0rd', 'changeme', 'secret', 'login', 'hello123'];
  VD.hasSequence = (pw) => {
    const s = pw.toLowerCase();
    for (let i = 0; i + 2 < s.length; i++) {
      const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
      if ((b - a === 1 && c - b === 1) || (a - b === 1 && b - c === 1) || (a === b && b === c)) return true;
    }
    return /qwer|asdf|zxcv|wasd/.test(s);
  };
  VD.isCommon = (pw) => { const s = pw.toLowerCase(); return COMMON.includes(s) || COMMON.some((c) => s.startsWith(c) && s.length - c.length <= 3); };
  VD.strength = (pw) => {
    if (!pw) return { bits: 0, level: -1, label: '—', issues: [] };
    const issues = [];
    let bits;
    const words = pw.split(/[-_ .]/).filter(Boolean);
    if (words.length >= 4 && words.every((w) => VD.wordlist.includes(w.toLowerCase()))) {
      bits = words.length * Math.log2(VD.wordlist.length);
    } else {
      let pool = 0;
      if (/[a-z]/.test(pw)) pool += 26;
      if (/[A-Z]/.test(pw)) pool += 26;
      if (/[0-9]/.test(pw)) pool += 10;
      if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
      bits = pw.length * Math.log2(Math.max(pool, 2));
      const uniq = new Set(pw).size;
      if (uniq < pw.length / 2) bits *= 0.6;
    }
    if (VD.isCommon(pw)) { issues.push('推測しやすい'); bits = Math.min(bits, 10); }
    if (VD.hasSequence(pw)) { issues.push('連続・繰り返し文字'); bits *= 0.8; }
    if (pw.length < 12) issues.push('12文字未満');
    const level = bits < 28 ? 0 : bits < 45 ? 1 : bits < 65 ? 2 : bits < 90 ? 3 : 4;
    return { bits: Math.round(bits), level, label: ['非常に弱い', '弱い', '普通', '強い', '非常に強い'][level], issues };
  };

  /* ---------- 生成（CSPRNG・偏りなし） ---------- */
  VD.wordlist = ('acorn adapt aisle alarm album alley amber anchor angle ankle apple apron arena armor arrow atlas attic audio autumn avenue badge bagel baker balmy bamboo banjo barley barrel basil basket beacon beaver bench berry bison blade blanket blaze blossom border bottle boulder bracket branch breeze brick bridge bronze brook bucket buffalo bundle burrow butter cabin cactus camel candle canoe canvas canyon carbon cargo carpet castle cedar cellar chalk channel cherry chimney cider cinder circle citrus clamp clover cobalt cocoa comet copper coral cotton cradle crater crayon creek cricket crystal cupboard current cushion dagger daisy dawn delta denim desert dial diesel dolphin domino dragon drift drum dune eagle easel echo ember emerald engine falcon feather fennel ferry fiddle field fig fjord flame flannel flask fleece flint forest fossil fountain fox frost galaxy garden garnet gazebo geyser ginger glacier globe goblet gondola granite gravel grove guitar hammer harbor harvest hazel helmet heron hickory honey horizon hornet iceberg igloo indigo island ivory jacket jasmine jigsaw jungle kayak kernel kettle kiwi ladder lagoon lantern larch lava ledger lemon lilac linen lobster locket lotus lumber magnet mango maple marble meadow melon mesa meteor mint mirror mitten mosaic moss mural nectar needle nest nickel nutmeg oasis ocean olive onyx orbit orchard otter oyster paddle palm panda parcel pebble pepper piano pillow pine planet plaza plum pocket pollen pond poppy prairie pumpkin quartz quill radar raven reef ribbon ridge river robin rocket saddle saffron salmon sandal satin sequoia shadow shell shore silver sketch sleet slope socket sparrow spruce stable stone summit sunset swan tablet tango tea thistle thunder tiger timber tulip tundra turtle umbrella valley velvet violet volcano wagon walnut walrus willow window winter wizard yarn yogurt zebra zenith').split(' ');
  VD.gen = {
    sets: { upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lower: 'abcdefghijklmnopqrstuvwxyz', digits: '0123456789', symbols: '!#$%&()*+,-./:;<=>?@[]^_{|}~' },
    similar: 'Il1O0o|`\'"',
    /* opts: {length, upper, lower, digits, symbols, excludeSimilar, exclude} */
    chars(opts) {
      const len = Math.floor(Number(opts.length));
      if (!(len >= 12 && len <= 128)) throw new Error('長さは12〜128で指定してください');
      const ex = new Set((opts.exclude || '') + (opts.excludeSimilar ? this.similar : ''));
      const groups = ['upper', 'lower', 'digits', 'symbols'].filter((k) => opts[k]).map((k) => [...this.sets[k]].filter((c) => !ex.has(c)));
      if (!groups.length || groups.some((g) => !g.length)) throw new Error('使える文字がありません。文字の種類か除外文字を見直してください');
      if (groups.length > len) throw new Error('長さが文字の種類の数より短すぎます');
      const all = groups.flat();
      const out = groups.map((g) => g[VD.randInt(g.length)]);
      while (out.length < len) out.push(all[VD.randInt(all.length)]);
      for (let i = out.length - 1; i > 0; i--) { const j = VD.randInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
      return out.join('');
    },
    passphrase(words, sep) {
      const n = Math.floor(Number(words));
      if (!(n >= 4 && n <= 12)) throw new Error('語数は4〜12で指定してください');
      const out = []; for (let i = 0; i < n; i++) out.push(VD.wordlist[VD.randInt(VD.wordlist.length)]);
      return out.join(sep == null ? '-' : sep);
    },
  };

  /* ---------- 暗号（WebCrypto） ----------
   * 仕様の Argon2id はブラウザ標準に無いため、デモでは PBKDF2-SHA-256（600,000回）で代用する。
   * 通常スロット: HKDF(パスワード由来鍵 ‖ 物理キー秘密) → KEK → DEKを解除
   * 復旧スロット: HKDF(復旧キー ‖ 物理キー秘密) → KEK → DEKを解除 */
  const KDF_ITER = 600000;
  const FORMAT = 'vaultdesk-demo/1';
  async function pbkdf2(password, salt) {
    const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KDF_ITER }, base, 256));
  }
  async function hkdfKey(ikm, salt, info) {
    const base = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function gcmEnc(key, data, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad), tagLength: 128 }, key, data));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function gcmDec(key, box, aad) {
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(aad), tagLength: 128 }, key, unb64(box.ct)));
  }
  const importDek = (raw) => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const slotAad = (vid, slot) => `${FORMAT}|${vid}|${slot.id}|${slot.purpose}|${slot.keyId}`;
  const blobAad = (vid, gen) => `${FORMAT}|${vid}|data|${gen}`;
  VD.formatRecoveryKey = (u8) => { const h = [...u8].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase(); return h.match(/.{8}/g).join('-'); };
  VD.parseRecoveryKey = (s) => { const h = String(s).replace(/[^0-9a-fA-F]/g, ''); if (h.length !== 64) return null; return Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16))); };

  /* 保管庫（ロック中も保持する暗号化済みの状態） */
  VD.vault = null; // {id, format, generation, salt, slots:[], blob, keys:[], theme, failCount, lockUntil, backups:[], media}
  VD.data = null; // 解錠中のみ存在する復号データ
  let dekKey = null; // 解錠中のみ
  let pwBits = null; // 解錠中のみ（スロット再構築用）

  /* 物理キーの模擬（実機の hmac-secret 出力の代わりに乱数を保持する） */
  function newKey(role) { return { id: VD.uid(), role, name: role === 'primary' ? '主キー' : '予備キー', secret: b64(crypto.getRandomValues(new Uint8Array(32))), revoked: false, registeredAt: VD.now() }; }
  VD.keys = {
    list: () => (VD.vault ? VD.vault.keys : []),
    active: () => (VD.vault ? VD.vault.keys.filter((k) => !k.revoked) : []),
    byId: (id) => (VD.vault ? VD.vault.keys.find((k) => k.id === id) : null),
  };
  async function buildSlot(purpose, key, secretIkm, dekRaw) {
    const slot = { id: VD.uid(), purpose, keyId: key.id };
    const kek = await hkdfKey(concat(secretIkm, unb64(key.secret)), enc.encode(VD.vault.id), `${FORMAT}/${purpose}`);
    Object.assign(slot, await gcmEnc(kek, dekRaw, slotAad(VD.vault.id, slot)));
    return slot;
  }
  async function openSlot(purpose, keyId, secretIkm) {
    const key = VD.keys.byId(keyId);
    if (!key || key.revoked) return null;
    const slot = VD.vault.slots.find((s) => s.purpose === purpose && s.keyId === keyId);
    if (!slot) return null;
    try {
      const kek = await hkdfKey(concat(secretIkm, unb64(key.secret)), enc.encode(VD.vault.id), `${FORMAT}/${purpose}`);
      return await gcmDec(kek, slot, slotAad(VD.vault.id, slot));
    } catch (e) { return null; }
  }
  async function encryptData(dek) {
    VD.vault.generation += 1;
    VD.vault.blob = await gcmEnc(dek, enc.encode(JSON.stringify(VD.data)), blobAad(VD.vault.id, VD.vault.generation));
    VD.vault.blob.gen = VD.vault.generation;
  }
  async function decryptBlob(dek, blob) {
    return JSON.parse(dec.decode(await gcmDec(dek, blob, blobAad(VD.vault.id, blob.gen))));
  }

  VD.crypto = {
    iterations: KDF_ITER,
    /* 新しい保管庫を作る（物理キーは registerKey で後から登録） */
    async createVault(password) {
      VD.vault = { id: VD.uid(), format: FORMAT, generation: 0, salt: b64(crypto.getRandomValues(new Uint8Array(16))), slots: [], blob: null, keys: [], theme: VD.vault ? VD.vault.theme : 'light', failCount: 0, lockUntil: 0, backups: [], media: false, createdAt: VD.now(), pendingAudit: [], lastBackupAt: 0 };
      const dekRaw = crypto.getRandomValues(new Uint8Array(32));
      pwBits = await pbkdf2(password, unb64(VD.vault.salt));
      dekKey = await importDek(dekRaw);
      VD.data = VD.emptyData();
      await encryptData(dekKey);
      VD._setup = { dekRaw }; // 初期設定の間だけ保持
      return VD.vault.id;
    },
    /* 初期設定中に物理キーを登録する */
    async registerKey(role) {
      const raw = VD._setup && VD._setup.dekRaw;
      if (!raw) throw new Error('setup');
      const key = newKey(role);
      VD.vault.keys.push(key);
      VD.vault.slots.push(await buildSlot('normal', key, pwBits, raw));
      return key;
    },
    /* 復旧キーを発行し、登録済みの各物理キーに復旧スロットを作る */
    async issueRecoveryKey() {
      const raw = VD._setup && VD._setup.dekRaw;
      if (!raw) throw new Error('setup');
      const rk = crypto.getRandomValues(new Uint8Array(32));
      VD.vault.slots = VD.vault.slots.filter((s) => s.purpose !== 'recovery');
      for (const k of VD.keys.active()) VD.vault.slots.push(await buildSlot('recovery', k, rk, raw));
      const s = VD.formatRecoveryKey(rk); wipe(rk);
      return s;
    },
    finishSetup() { if (VD._setup) { wipe(VD._setup.dekRaw); VD._setup = null; } },
    async unlock(password, keyId) {
      const bits = await pbkdf2(password, unb64(VD.vault.salt));
      const raw = await openSlot('normal', keyId, bits);
      if (!raw) { wipe(bits); return false; }
      dekKey = await importDek(raw); wipe(raw);
      try { VD.data = await decryptBlob(dekKey, VD.vault.blob); } catch (e) { dekKey = null; wipe(bits); throw new Error('integrity'); }
      pwBits = bits;
      return true;
    },
    /* 再認証（DEKを解除できるかで判定） */
    async verify(password, keyId) {
      const bits = await pbkdf2(password, unb64(VD.vault.salt));
      const raw = await openSlot('normal', keyId, bits);
      wipe(bits); if (raw) { wipe(raw); return true; } return false;
    },
    /* 復旧：復旧キー＋登録済み物理キー → 新しいパスワード。復旧キーも更新する */
    async recover(recoveryStr, keyId, newPassword) {
      const rk = VD.parseRecoveryKey(recoveryStr);
      if (!rk) return { ok: false, reason: 'format' };
      const raw = await openSlot('recovery', keyId, rk); wipe(rk);
      if (!raw) return { ok: false, reason: 'auth' };
      dekKey = await importDek(raw);
      try { VD.data = await decryptBlob(dekKey, VD.vault.blob); } catch (e) { wipe(raw); return { ok: false, reason: 'integrity' }; }
      VD.vault.salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      pwBits = await pbkdf2(newPassword, unb64(VD.vault.salt));
      VD._setup = { dekRaw: raw };
      VD.vault.slots = [];
      for (const k of VD.keys.active()) VD.vault.slots.push(await buildSlot('normal', k, pwBits, raw));
      const newRecovery = await VD.crypto.issueRecoveryKey();
      VD.crypto.finishSetup();
      await encryptData(dekKey);
      return { ok: true, recoveryKey: newRecovery };
    },
    /* 物理キーを無効化し、DEKを更新して残りのキーで再暗号化する（要：解錠中） */
    async revokeKey(keyId) {
      const key = VD.keys.byId(keyId); if (!key || !pwBits) return null;
      key.revoked = true; key.revokedAt = VD.now();
      const raw = crypto.getRandomValues(new Uint8Array(32));
      dekKey = await importDek(raw);
      VD._setup = { dekRaw: raw };
      VD.vault.slots = [];
      for (const k of VD.keys.active()) VD.vault.slots.push(await buildSlot('normal', k, pwBits, raw));
      const rk = await VD.crypto.issueRecoveryKey();
      VD.crypto.finishSetup();
      await encryptData(dekKey);
      return rk;
    },
    /* 予備キーなどを追加登録する（要：解錠中） */
    async addKey(role) {
      if (!pwBits) return null;
      const raw = crypto.getRandomValues(new Uint8Array(32));
      dekKey = await importDek(raw);
      const key = newKey(role); VD.vault.keys.push(key);
      VD._setup = { dekRaw: raw };
      VD.vault.slots = [];
      for (const k of VD.keys.active()) VD.vault.slots.push(await buildSlot('normal', k, pwBits, raw));
      const rk = await VD.crypto.issueRecoveryKey();
      VD.crypto.finishSetup();
      await encryptData(dekKey);
      return { key, recoveryKey: rk };
    },
    /* 復旧キーだけを再発行する（要：解錠中）。DEKも更新し、古い復旧キーを使えなくする */
    async reissueRecoveryKey() {
      if (!pwBits) return null;
      const raw = crypto.getRandomValues(new Uint8Array(32));
      dekKey = await importDek(raw);
      VD._setup = { dekRaw: raw };
      VD.vault.slots = [];
      for (const k of VD.keys.active()) VD.vault.slots.push(await buildSlot('normal', k, pwBits, raw));
      const rk = await VD.crypto.issueRecoveryKey();
      VD.crypto.finishSetup();
      await encryptData(dekKey);
      return rk;
    },
    /* 暗号化ファイル（.vaultdesk）の作成・読込：ファイル用パスワードで独立に暗号化 */
    async exportFile(obj, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const bits = await pbkdf2(password, salt);
      const key = await subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt']); wipe(bits);
      const header = { format: FORMAT + '/export', vaultId: VD.vault.id, generation: VD.vault.generation, kdf: { name: 'PBKDF2-SHA-256', iterations: KDF_ITER, salt: b64(salt) }, createdAt: new Date().toISOString() };
      const box = await gcmEnc(key, enc.encode(JSON.stringify(obj)), JSON.stringify(header));
      return JSON.stringify({ header, iv: box.iv, ct: box.ct });
    },
    async importFile(text, password) {
      const f = JSON.parse(text);
      if (!f || !f.header || f.header.format !== FORMAT + '/export') throw new Error('format');
      const it = f.header.kdf && f.header.kdf.iterations;
      if (!(it >= 100000 && it <= 5000000)) throw new Error('kdf');
      const bits = await pbkdf2(password, unb64(f.header.kdf.salt));
      const key = await subtle.importKey('raw', bits, 'AES-GCM', false, ['decrypt']); wipe(bits);
      return { header: f.header, data: JSON.parse(dec.decode(await gcmDec(key, f, JSON.stringify(f.header)))) };
    },
    async backupSnapshot() { return { gen: VD.vault.generation, at: VD.now(), blob: JSON.parse(JSON.stringify(VD.vault.blob)), count: VD.data.items.length }; },
    async restoreSnapshot(snap) {
      const data = await decryptBlob(dekKey, snap.blob); // 改ざん・別保管庫なら失敗する
      VD.data = data; await encryptData(dekKey); return true;
    },
    wipeSession() { wipe(pwBits); pwBits = null; dekKey = null; },
  };

  /* ---------- データ ---------- */
  VD.defaultSettings = () => ({ autoLockSec: 60, clipboardSec: 10, remaskSec: 10, historyCount: 0, lockOnHide: true, trashDays: 7, sort: 'updated' });
  VD.emptyData = () => ({ items: [], folders: [], trash: [], audit: [], settings: VD.defaultSettings(), recent: [] });
  VD.save = async () => {
    if (!VD.data || !dekKey) return;
    await encryptData(dekKey);
    VD.backup.auto();
  };
  VD.audit = (type, target, result) => {
    const e = { id: VD.uid(), at: VD.now(), type, target: target || '', result: result || '成功' };
    if (VD.data) VD.data.audit.unshift(e); else if (VD.vault) VD.vault.pendingAudit.unshift(e);
  };
  VD.findItem = (id) => (VD.data ? VD.data.items.find((x) => x.id === id) : null);
  VD.folderPath = (id) => {
    if (!VD.data || !id) return '';
    const out = []; let f = VD.data.folders.find((x) => x.id === id), guard = 0;
    while (f && guard++ < 12) { out.unshift(f.name); f = VD.data.folders.find((x) => x.id === f.parentId); }
    return out.join(' / ');
  };
  VD.itemNo = (item) => VD.pad2((VD.data.items.indexOf(item) + 1));
  VD.touchRecent = (id, kind) => {
    const it = VD.findItem(id); if (!it) return;
    it.lastUsedAt = VD.now();
    VD.data.recent = [{ id, kind, at: VD.now() }, ...VD.data.recent.filter((r) => r.id !== id)].slice(0, 20);
  };
  VD.purgeTrash = () => {
    if (!VD.data) return 0;
    const limit = VD.now() - VD.data.settings.trashDays * 86400000;
    const before = VD.data.trash.length;
    VD.data.trash = VD.data.trash.filter((t) => t.deletedAt > limit);
    return before - VD.data.trash.length;
  };

  /* ---------- バックアップ（デモ：外付け媒体を模擬） ---------- */
  VD.backup = {
    keep: 10,
    async run(manual) {
      if (!VD.data) return { ok: false, reason: 'locked' };
      if (!VD.vault.media) { VD.vault.backupPending = true; return { ok: false, reason: 'media' }; }
      const snap = await VD.crypto.backupSnapshot();
      try { await VD.crypto.restoreCheck(snap); } catch (e) { return { ok: false, reason: 'verify' }; }
      snap.verified = true;
      VD.vault.backups.unshift(snap);
      if (VD.vault.backups.length > this.keep) VD.vault.backups.length = this.keep; // 成功後にのみ古い世代を削除
      VD.vault.lastBackupAt = snap.at; VD.vault.backupPending = false;
      VD.audit('バックアップ', manual ? '手動' : '自動', '成功');
      return { ok: true, snap };
    },
    auto() { this.run(false).then(() => VD.refreshStatus && VD.refreshStatus()); },
  };
  VD.crypto.restoreCheck = async (snap) => { await decryptBlob(dekKey, snap.blob); };

  /* ---------- 失敗時の待機 ---------- */
  VD.backoffFor = (n) => (n <= 2 ? 0 : [5, 15, 30, 60, 300, 900][Math.min(n - 3, 5)] || 1800) * 1000;
  VD.backoff = {
    remaining() { return VD.vault ? Math.max(0, VD.vault.lockUntil - VD.now()) : 0; },
    fail() { VD.vault.failCount += 1; const n = VD.vault.failCount; VD.vault.lockUntil = VD.now() + (n >= 9 ? 1800000 : VD.backoffFor(n)); return n; },
    reset() { VD.vault.failCount = 0; VD.vault.lockUntil = 0; },
  };

  /* ---------- セッション・画面遷移 ---------- */
  VD.session = { screen: 'welcome', route: { name: 'list', section: 'all' }, selectedId: null, revealed: {}, demoHint: null, tokens: [], navOpen: false };
  VD.screens = {}; // screen名 → () => html（全画面）
  VD.views = {}; // ルート名 → (route) => {head, body, detail, noDetail}
  VD.actions = {}; VD.inputs = {}; VD.submits = {}; VD.after = [];
  VD.go = (route) => { VD.session.route = Object.assign({ section: 'all' }, route); VD.session.navOpen = false; VD.render(); const m = document.getElementById('main'); if (m) m.scrollTop = 0; };
  VD.show = (screen) => { VD.session.screen = screen; VD.render(); };
  VD.select = (id) => { VD.session.selectedId = id; VD.session.detailOpen = !!id; VD.render(); };

  function sidebar() {
    const d = VD.data, r = VD.session.route, cur = (name, sec, fid) => (r.name === name && (sec == null || r.section === sec) && (fid == null || r.folderId === fid) ? ' aria-current="page"' : '');
    const cnt = (n) => `<span class="count">${n}</span>`;
    const folderTree = (parentId, depth) => d.folders.filter((f) => (f.parentId || null) === parentId).sort((a, b) => a.name.localeCompare(b.name, 'ja')).map((f) => {
      const n = d.items.filter((i) => i.folderId === f.id).length;
      return `<button type="button" class="nav-item ${depth === 1 ? 'indent' : depth >= 2 ? 'indent2' : ''}" data-act="nav" data-name="list" data-section="folder" data-folder="${f.id}"${cur('list', 'folder', f.id)}>${VD.icon('folder')}<span>${VD.esc(f.name)}</span>${cnt(n)}</button>` + (depth < 9 ? folderTree(f.id, depth + 1) : '');
    }).join('');
    return `
      <button type="button" class="new-btn" data-act="nav" data-name="new"${r.name === 'new' ? ' aria-current="page"' : ''}>＋ 新規登録</button>
      <div class="nav" role="list">
        <button type="button" class="nav-item" data-act="nav" data-name="list" data-section="all"${cur('list', 'all')}>すべて${cnt(d.items.length)}</button>
        <button type="button" class="nav-item" data-act="nav" data-name="list" data-section="fav"${cur('list', 'fav')}>${VD.icon('star')}お気に入り${cnt(d.items.filter((i) => i.favorite).length)}</button>
        <button type="button" class="nav-item" data-act="nav" data-name="list" data-section="pin"${cur('list', 'pin')}>${VD.icon('pin')}ピン留め${cnt(d.items.filter((i) => i.pinned).length)}</button>
        <button type="button" class="nav-item" data-act="nav" data-name="list" data-section="recent"${cur('list', 'recent')}>${VD.icon('clock')}最近使用</button>
        <button type="button" class="nav-item" data-act="nav" data-name="diagnostics"${cur('diagnostics')}>${VD.icon('shield')}診断</button>
        <button type="button" class="nav-item" data-act="nav" data-name="generator"${cur('generator')}>${VD.icon('dice')}パスワード生成</button>
      </div>
      <div class="nav">
        <div class="nav-label"><span>フォルダ</span><button type="button" data-act="folder-add" aria-label="フォルダを追加">${VD.icon('plus')}</button></div>
        ${folderTree(null, 0) || '<span class="nav-item" style="opacity:.8">フォルダはありません</span>'}
      </div>
      <div class="nav nav-bottom">
        <button type="button" class="nav-item" data-act="nav" data-name="trash"${cur('trash')}>${VD.icon('trash')}ゴミ箱${cnt(d.trash.length)}</button>
        <button type="button" class="nav-item" data-act="nav" data-name="settings"${['settings', 'backup', 'import', 'export', 'audit'].includes(r.name) ? ' aria-current="page"' : ''}>${VD.icon('gear')}設定</button>
        <button type="button" class="nav-item" data-act="lock">${VD.icon('lock')}今すぐロック<span class="count">Ctrl+L</span></button>
      </div>`;
  }

  function shell() {
    const r = VD.session.route;
    const view = VD.views[r.name];
    const v = view ? view(r) : { body: `<div class="page-body">この画面は準備中です</div>` };
    const noDetail = v.detail == null;
    return `
      <a class="skip" href="#main">本文へ移動</a>
      <div class="shell${noDetail ? ' no-detail' : ''}">
        <header class="titlebar">
          <div style="display:flex;align-items:center;gap:4px">
            <button type="button" class="menu-btn" data-act="toggle-nav" aria-label="メニュー" aria-expanded="${VD.session.navOpen}">${VD.icon('menu')}</button>
            <span class="brand">VaultDesk</span>
          </div>
          <div class="right"><span class="autolock" id="autolock-left" aria-live="off"></span><span class="offline">${VD.icon('offline')}OFFLINE</span></div>
        </header>
        <nav class="sidebar${VD.session.navOpen ? ' open' : ''}" aria-label="ワークスペース">${sidebar()}</nav>
        <main class="main" id="main" tabindex="-1">${v.head || ''}${v.body || ''}</main>
        ${noDetail ? '' : `<aside class="detail${VD.session.detailOpen ? ' open' : ''}" aria-label="詳細">${v.detail}</aside>`}
      </div>`;
  }

  VD.render = () => {
    const root = document.getElementById('app');
    const ae = document.activeElement, focusId = ae && ae.id, selS = ae && ae.selectionStart, selE = ae && ae.selectionEnd;
    const mainEl = document.getElementById('main'), scroll = mainEl ? mainEl.scrollTop : 0;
    document.documentElement.dataset.theme = VD.themeResolved();
    let html;
    if (VD.session.screen === 'main' && VD.data) html = shell();
    else { const s = VD.screens[VD.session.screen]; html = s ? s() : ''; }
    root.innerHTML = html;
    const m2 = document.getElementById('main'); if (m2) m2.scrollTop = scroll;
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); try { if (selS != null) el.setSelectionRange(selS, selE); } catch (e) { /* noop */ } } }
    VD.after.splice(0).forEach((fn) => fn());
    VD.refreshStatus && VD.refreshStatus();
  };
  VD.refreshStatus = () => {
    const el = document.getElementById('autolock-left');
    if (el && VD.data) el.textContent = `自動ロックまで ${Math.max(0, Math.ceil((VD.idle.deadline - VD.now()) / 1000))}秒`;
  };

  /* ---------- テーマ ---------- */
  VD.themeResolved = () => {
    const t = VD.vault ? VD.vault.theme : VD.session.theme || 'light';
    if (t === 'os') return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    return t;
  };
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => VD.render());

  /* ---------- ロック・自動ロック ---------- */
  VD.lock = (reason) => {
    if (!VD.data) return;
    VD.audit('ロック', reason || '手動', '成功');
    VD.crypto.wipeSession();
    VD.data = null;
    VD.session.revealed = {}; VD.session.tokens = []; VD.session.selectedId = null; VD.session.detailOpen = false;
    VD.session.route = { name: 'list', section: 'all' };
    VD.modal.close(true); VD.toast.clearSecretToasts();
    VD.session.lockReason = reason;
    VD.show('unlock');
  };
  VD.idle = {
    deadline: 0, timer: null,
    reset() { if (!VD.data) return; this.deadline = VD.now() + VD.data.settings.autoLockSec * 1000; },
    start() {
      this.reset(); clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (!VD.data) return;
        if (VD.now() >= this.deadline) VD.lock('自動（無操作）'); else VD.refreshStatus();
        VD.tick && VD.tick();
      }, 1000);
    },
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => VD.idle.reset(), { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden && VD.data && VD.data.settings.lockOnHide) VD.lock('画面の非表示'); });

  /* ---------- モーダル（フォーカストラップ・Escで閉じる） ---------- */
  VD.modal = {
    stack: null,
    open({ html, wide, danger, label, onClose, persistent }) {
      this.close(true);
      const opener = document.activeElement;
      const root = document.getElementById('modal-root');
      root.innerHTML = `<div class="modal-backdrop" data-act="modal-backdrop"><div class="modal${wide ? ' wide' : ''}${danger ? ' danger' : ''}" role="dialog" aria-modal="true" aria-label="${VD.esc(label || '')}">${html}</div></div>`;
      document.getElementById('app').setAttribute('aria-hidden', 'true');
      this.stack = { opener, onClose, persistent };
      const first = root.querySelector('[autofocus], input, select, textarea, button');
      if (first) first.focus();
    },
    update(html) { const m = document.querySelector('#modal-root .modal'); if (m) m.innerHTML = html; },
    isOpen() { return !!this.stack; },
    close(silent) {
      const root = document.getElementById('modal-root'); if (!root) return;
      const st = this.stack; this.stack = null; root.innerHTML = '';
      document.getElementById('app').removeAttribute('aria-hidden');
      if (st) { if (st.onClose && !silent) st.onClose(); if (st.opener && st.opener.isConnected) st.opener.focus(); }
    },
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && VD.modal.isOpen() && !VD.modal.stack.persistent) { e.preventDefault(); VD.modal.close(); return; }
    if (e.key === 'Tab' && VD.modal.isOpen()) {
      const f = [...document.querySelectorAll('#modal-root .modal :is(a[href],button,input,select,textarea):not([disabled])')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L') && VD.data) { e.preventDefault(); VD.lock('手動（Ctrl+L）'); }
  });

  /* ---------- トースト ---------- */
  let toastSeq = 0;
  VD.toast = (opts) => {
    const id = 't' + ++toastSeq;
    const o = typeof opts === 'string' ? { title: opts } : opts;
    const region = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (o.kind === 'warn' ? ' warn' : ''); el.id = id; if (o.secret) el.dataset.secret = '1';
    el.setAttribute('role', o.kind === 'warn' ? 'alert' : 'status');
    el.innerHTML = `<div class="row1"><span>${o.kind === 'warn' ? VD.icon('alert') : VD.icon('check')} ${VD.esc(o.title)}</span>${o.big != null ? `<span class="serif" style="font-size:40px;line-height:1" data-big>${VD.esc(o.big)}</span>` : ''}</div>
      ${o.text ? `<div class="sub">${VD.esc(o.text)}</div>` : ''}
      ${o.progress ? '<div class="progress" aria-hidden="true"><span style="width:100%"></span></div>' : ''}
      <div class="btns">${(o.actions || []).map((a, i) => `<button type="button" class="btn-link" data-toast-act="${i}">${VD.esc(a.label)}</button>`).join('')}<button type="button" class="btn-link" data-toast-close>閉じる</button></div>`;
    region.appendChild(el);
    while (region.children.length > 3) region.firstElementChild.remove(); // 積み重ねは最大3件
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-toast-act]'); if (b) { const a = o.actions[+b.dataset.toastAct]; a && a.run && a.run(); }
      if (e.target.closest('[data-toast-close]')) VD.toast.close(id);
    });
    const dur = o.duration != null ? o.duration : o.progress ? 0 : o.kind === 'warn' ? 8000 : 4000; // 進行表示つき以外は自動で閉じる
    if (dur) setTimeout(() => VD.toast.close(id), dur);
    return {
      id, el,
      set(big, ratio, text) { const bg = el.querySelector('[data-big]'); if (bg && big != null) bg.textContent = big; const p = el.querySelector('.progress span'); if (p && ratio != null) p.style.width = Math.max(0, ratio * 100) + '%'; if (text) { const s = el.querySelector('.sub'); if (s) s.textContent = text; } },
    };
  };
  VD.toast.close = (id) => { const el = document.getElementById(id); if (el) el.remove(); };
  VD.toast.clearSecretToasts = () => document.querySelectorAll('#toasts [data-secret]').forEach((e) => e.remove());

  /* ---------- 物理キー（模擬）の選択UI ---------- */
  VD.keyPad = (ctx, opts) => {
    const sel = VD.session.keyTouch && VD.session.keyTouch.ctx === ctx ? VD.session.keyTouch.keyId : null;
    const keys = (opts && opts.keys) || VD.keys.list();
    const st = sel === 'unknown' ? ['bad', '未登録のキーです'] : sel ? ['ok', `${VD.esc((VD.keys.byId(sel) || {}).name || '')}にタッチしました`] : ['wait', 'キーにタッチしてください'];
    return `<div class="keypad" role="group" aria-label="物理キー（デモ）">
      <div class="title"><span>${VD.icon('key')} 物理キー（デモ）</span><span class="key-state"><span class="dot ${st[0]}" aria-hidden="true"></span>${st[1]}</span></div>
      <div class="sub">実機では物理キーを挿してPINを入力し、キーにタッチします。デモでは下のボタンで代用します。</div>
      <div class="btns">${keys.map((k) => `<button type="button" class="btn btn-sm" data-act="key-touch" data-ctx="${ctx}" data-key="${k.id}" ${k.revoked ? 'disabled' : ''} aria-pressed="${sel === k.id}">${VD.esc(k.name)}${k.revoked ? '（無効）' : ''}にタッチ</button>`).join('')}
      <button type="button" class="btn btn-sm" data-act="key-touch" data-ctx="${ctx}" data-key="unknown" aria-pressed="${sel === 'unknown'}">未登録のキー</button></div></div>`;
  };
  VD.touchedKey = (ctx) => (VD.session.keyTouch && VD.session.keyTouch.ctx === ctx ? VD.session.keyTouch.keyId : null);
  VD.actions['key-touch'] = (el) => {
    VD.session.keyTouch = { ctx: el.dataset.ctx, keyId: el.dataset.key };
    const pad = el.closest('.keypad'); if (pad) { const tmp = document.createElement('div'); tmp.innerHTML = VD.keyPad(el.dataset.ctx); pad.replaceWith(tmp.firstElementChild); const b = document.querySelector(`[data-act="key-touch"][data-ctx="${el.dataset.ctx}"][data-key="${el.dataset.key}"]`); if (b) b.focus(); }
  };

  /* ---------- 再認証（表示・コピー・出力・復元・鍵管理の都度） ----------
   * 戻り値の token は対象レコード・操作・30秒の期限に結び付き、1回だけ使える。 */
  VD.reauth = ({ recordId, op, label, subject }) => new Promise((resolve) => {
    const ctx = 'reauth';
    VD.session.keyTouch = null;
    let done = false;
    const finish = (tok) => { if (done) return; done = true; resolve(tok); };
    const body = (err, busy) => `
      <div style="display:flex;gap:14px;align-items:flex-start;margin-bottom:12px">
        ${recordId && VD.findItem(recordId) ? `<span class="tag">${VD.itemNo(VD.findItem(recordId))}</span>` : `<span class="tag">${VD.icon('lock')}</span>`}
        <div><h2>再認証</h2><div class="sub">${VD.esc(label)}${subject ? ' / ' + VD.esc(subject) : ''}</div></div></div>
      <p style="margin:0 0 14px">この認証はこの${recordId ? '項目・' : ''}この操作に1回だけ有効です。</p>
      <form data-submit="reauth" novalidate>
        <div class="field"><label for="ra-pw">マスターパスワード</label><input class="input" id="ra-pw" type="password" autocomplete="off" ${err ? 'aria-invalid="true" aria-describedby="ra-err"' : ''}></div>
        ${VD.keyPad(ctx)}
        ${err ? `<p class="warn" id="ra-err" role="alert">${VD.icon('alert')} ${VD.esc(err)}</p>` : ''}
        <div class="modal-actions"><button type="button" class="btn" data-act="modal-cancel">キャンセル</button><button type="submit" class="btn btn-primary" ${busy ? 'disabled' : ''}>${busy ? '確認しています…' : '認証して' + VD.esc(op === 'reveal' ? '表示' : op === 'copy' ? 'コピー' : '続ける')}</button></div>
      </form>`;
    VD.modal.open({ html: body(), label: '再認証', onClose: () => finish(null) });
    VD.submits.reauth = async (form) => {
      const pw = form.querySelector('#ra-pw').value;
      const keyId = VD.touchedKey(ctx);
      if (!pw) { VD.modal.update(body('マスターパスワードを入力してください')); return; }
      if (!keyId) { VD.modal.update(body('物理キーにタッチしてください')); return; }
      VD.modal.update(body(null, true));
      const ok = keyId !== 'unknown' && (await VD.crypto.verify(pw, keyId));
      if (!ok) { VD.audit('再認証', label, '失敗'); VD.modal.update(body('マスターパスワードまたは物理キーが正しくありません')); VD.session.keyTouch = null; return; }
      const tok = { id: VD.uid(), recordId: recordId || null, op, exp: VD.now() + 30000, used: false };
      VD.session.tokens.push(tok);
      VD.modal.close(true); finish(tok);
    };
  });
  VD.useToken = (tok, recordId, op) => {
    if (!tok || tok.used || tok.exp < VD.now() || tok.op !== op || (tok.recordId || null) !== (recordId || null)) return false;
    if (!VD.session.tokens.includes(tok)) return false;
    tok.used = true; VD.session.tokens = VD.session.tokens.filter((t) => t !== tok);
    return true;
  };

  /* ---------- 機密値の表示・コピー ---------- */
  VD.reveal = async (itemId, fieldKey, fieldLabel) => {
    const it = VD.findItem(itemId); if (!it) return;
    const tok = await VD.reauth({ recordId: itemId, op: 'reveal', label: `${fieldLabel}を表示`, subject: it.title });
    if (!VD.useToken(tok, itemId, 'reveal')) return;
    const k = itemId + ':' + fieldKey;
    VD.session.revealed[k] = VD.now() + VD.data.settings.remaskSec * 1000;
    VD.touchRecent(itemId, '閲覧'); VD.audit('表示', it.title);
    VD.render();
  };
  VD.isRevealed = (itemId, fieldKey) => { const t = VD.session.revealed[itemId + ':' + fieldKey]; return !!t && t > VD.now(); };
  VD.tick = () => {
    let changed = false;
    for (const [k, t] of Object.entries(VD.session.revealed)) if (t <= VD.now()) { delete VD.session.revealed[k]; changed = true; }
    if (changed && !VD.modal.isOpen()) VD.render();
    else document.querySelectorAll('[data-remask]').forEach((el) => { const t = VD.session.revealed[el.dataset.remask]; if (t) el.textContent = `${Math.max(0, Math.ceil((t - VD.now()) / 1000))}秒後に再マスク`; });
  };
  VD.copySecret = async (itemId, fieldKey, fieldLabel) => {
    const it = VD.findItem(itemId); if (!it) return;
    const value = it.fields[fieldKey] || (it.customFields || []).find((c) => c.id === fieldKey)?.value || '';
    const tok = await VD.reauth({ recordId: itemId, op: 'copy', label: `${fieldLabel}をコピー`, subject: it.title });
    if (!VD.useToken(tok, itemId, 'copy')) return;
    await VD.clipboard.copy(value, `${fieldLabel}をコピーしました`);
    VD.touchRecent(itemId, 'コピー'); VD.audit('コピー', it.title); VD.save(); VD.render();
  };
  VD.clipboard = {
    async copy(value, title) {
      try { await navigator.clipboard.writeText(value); } catch (e) { VD.toast({ title: 'クリップボードに書き込めませんでした', text: 'ブラウザの許可を確認してください', kind: 'warn', duration: 6000 }); return false; }
      const sec = VD.data ? VD.data.settings.clipboardSec : 10;
      const end = VD.now() + sec * 1000;
      let iv;
      const clear = async (manual) => {
        clearInterval(iv); VD.toast.close(t.id);
        let current = null;
        try { current = await navigator.clipboard.readText(); } catch (e) { current = null; }
        if (current === value) { try { await navigator.clipboard.writeText(''); } catch (e) { /* noop */ } VD.toast({ title: 'クリップボードを消去しました', duration: 3000 }); }
        else if (current == null) {
          if (manual) { try { await navigator.clipboard.writeText(''); VD.toast({ title: 'クリップボードを消去しました', duration: 3000 }); } catch (e) { /* noop */ } }
          else VD.toast({ title: 'クリップボードを確認できませんでした', text: '読み取りが許可されていないため、自動消去していません。「今すぐ消去」を使うか、別の内容をコピーしてください。', kind: 'warn', duration: 9000 });
        } else VD.toast({ title: 'クリップボードは消去しませんでした', text: '別の内容がコピーされていたため、そのままにしています。', duration: 4000 });
      };
      const t = VD.toast({ title, big: sec, text: '秒後にクリップボードから消去します', progress: true, secret: true, actions: [{ label: '今すぐ消去', run: () => clear(true) }] });
      iv = setInterval(() => { const left = end - VD.now(); if (left <= 0) clear(false); else t.set(Math.ceil(left / 1000), left / (sec * 1000)); }, 250);
      return true;
    },
  };

  /* ---------- イベント委譲 ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.dataset.act === 'modal-backdrop' && e.target !== el) return;
    const fn = VD.actions[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('input', (e) => { const el = e.target.closest('[data-on-input]'); if (el && VD.inputs[el.dataset.onInput]) VD.inputs[el.dataset.onInput](el, e); });
  document.addEventListener('change', (e) => { const el = e.target.closest('[data-on-change]'); if (el && VD.inputs[el.dataset.onChange]) VD.inputs[el.dataset.onChange](el, e); });
  document.addEventListener('submit', (e) => { const f = e.target.closest('[data-submit]'); if (f) { e.preventDefault(); const fn = VD.submits[f.dataset.submit]; if (fn) fn(f, e); } });

  VD.actions['modal-cancel'] = () => VD.modal.close();
  VD.actions['modal-backdrop'] = () => { if (VD.modal.stack && !VD.modal.stack.persistent) VD.modal.close(); };
  VD.actions.lock = () => VD.lock('手動');
  VD.actions['toggle-nav'] = () => { VD.session.navOpen = !VD.session.navOpen; VD.render(); };
  VD.actions.nav = (el) => {
    const r = { name: el.dataset.name, section: el.dataset.section || 'all' };
    if (el.dataset.folder) r.folderId = el.dataset.folder;
    if (r.name !== 'list') { VD.session.selectedId = null; VD.session.detailOpen = false; }
    VD.go(r);
  };

  /* ---------- サンプルデータ ---------- */
  VD.seed = () => {
    const d = VD.data, t = VD.now(), day = 86400000;
    const fA = { id: VD.uid(), name: 'サンプルフォルダA', parentId: null }, fA1 = { id: VD.uid(), name: 'サブフォルダ1', parentId: fA.id }, fB = { id: VD.uid(), name: 'サンプルフォルダB', parentId: null };
    d.folders.push(fA, fA1, fB);
    const mk = (type, title, fields, extra) => Object.assign({ id: VD.uid(), type, title, fields, folderId: null, tags: [], favorite: false, pinned: false, createdAt: t - 40 * day, updatedAt: t - 3 * day, lastUsedAt: null, customFields: [], history: [] }, extra);
    d.items.push(
      mk('login', 'サンプルサービス', { url: 'https://example.com', username: 'sample', email: 'sample@example.com', password: VD.gen.chars({ length: 24, upper: 1, lower: 1, digits: 1, symbols: 1 }), notes: '' }, { folderId: fA1.id, tags: ['personal'], favorite: true, updatedAt: t - day }),
      mk('wifi', 'サンプルWi-Fi', { ssid: 'sample-network', password: 'SampleShared-2026', security: 'WPA3', notes: '' }, { folderId: fB.id, tags: ['home'] }),
      mk('card', 'サンプルカード', { number: '0000 0000 0000 0000', holder: 'SAMPLE TARO', expiry: '12/29', notes: 'デモ用のダミー番号' }, { folderId: fA.id }),
      mk('api', 'サンプルAPIキー', { service: 'Sample Cloud', keyId: 'sample-key-01', secret: VD.gen.chars({ length: 40, upper: 1, lower: 1, digits: 1 }), expiresAt: new Date(t - 5 * day).toISOString().slice(0, 10), notes: '' }, { tags: ['work'], pinned: true }),
      mk('license', 'サンプルライセンス', { product: 'Sample Editor', licenseKey: 'SAMPLE-0000-1111-2222', notes: '' }, {}),
      mk('note', 'サンプルメモ', { body: 'これはデモ用の機密メモです。' }, { tags: ['personal'] }),
      mk('login', 'サンプル旧サービス', { url: 'https://old.example.com', username: 'sample-old', email: '', password: 'password123', notes: '' }, { tags: ['personal'], updatedAt: t - 400 * day }),
      mk('server', 'サンプルサーバー', { host: 'server.example.com', user: 'admin', credential: 'SampleShared-2026', notes: '' }, { folderId: fB.id, tags: ['work'] }),
    );
    d.trash.push({ item: mk('login', 'サンプル削除済み', { url: 'https://deleted.example.com', username: 'x', password: VD.gen.chars({ length: 20, upper: 1, lower: 1, digits: 1 }) }, {}), deletedAt: t - 2 * day });
  };

  VD.boot = () => {
    document.getElementById('app').addEventListener('click', () => {}, { passive: true });
    VD.render();
  };
})();
