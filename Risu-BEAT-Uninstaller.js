//@name risubeat_uninstaller
//@display-name Risu-BEAT 데이터 삭제
//@api 3.0
//@version 1.0.0
//@link https://github.com/HHHedge/Risu-BEAT GitHub

/*
 * Risu-BEAT 데이터 삭제 도구 (API 3.0)
 *
 *  Risu-BEAT가 남긴 데이터만 골라서 지운다.
 *   · 플레이 기록·설정: RisuAI 계정 DB의 플러그인 저장소 (기기 간 동기화됨 → 모든 기기에서 지워짐)
 *       risubeat_settings · risubeat_bests, 예전 버전이 쓰던 settings · bests (내용이 Risu-BEAT 것일 때만)
 *   · 받아 둔 기본곡: 이 기기의 로컬 플러그인 저장소 (기기마다 따로) — risubeat_ 로 시작하는 키
 *  다른 플러그인이 같은 저장소에 둔 데이터는 건드리지 않는다.
 *
 *  실행: RisuAI 설정 화면 왼쪽 메뉴 → "Risu-BEAT 데이터 삭제"
 */

(async () => {
  'use strict';
  const HAS_RISU = typeof Risuai !== 'undefined';
  const R = HAS_RISU ? Risuai : window.__mockRisuai;
  if (!R) { console.log('Risu-BEAT 데이터 삭제: RisuAI 밖에서는 동작하지 않습니다'); return; }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseJ = (v) => { try { return v ? (typeof v === 'string' ? JSON.parse(v) : v) : null; } catch (e) { return null; } };

  /* ---------- 대상 찾기 ---------- */
  const NEW_KEYS = ['risubeat_settings', 'risubeat_bests'];
  // 예전 일반 이름 키는 내용이 Risu-BEAT 것인지 확인한 뒤에만 대상에 넣는다 (Risu-BEAT 본체와 같은 기준)
  const isBeatSettings = (o) => !!(o && typeof o === 'object' && !Array.isArray(o) && 'lastSong' in o && 'judgeGap' in o && ('noteMs' in o || 'hs' in o || 'visMs' in o));
  const isBeatBests = (o) => !!(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0 && Object.keys(o).every((k) => /^v\d+\|/.test(k)));
  let LPS = null;
  async function lps() {
    if (LPS) return LPS;
    try { if (typeof R.getLocalPluginStorage === 'function') LPS = await R.getLocalPluginStorage(); } catch (e) { LPS = null; }
    return LPS;
  }
  async function scanPlay() {
    const keys = []; let records = 0, settings = false;
    for (const k of NEW_KEYS) {
      const o = parseJ(await R.pluginStorage.getItem(k));
      if (o == null) continue;
      keys.push(k);
      if (k === 'risubeat_bests' && typeof o === 'object') records += Object.keys(o).length; else settings = true;
    }
    const os = parseJ(await R.pluginStorage.getItem('settings'));
    if (isBeatSettings(os)) { keys.push('settings'); settings = true; }
    const ob = parseJ(await R.pluginStorage.getItem('bests'));
    if (isBeatBests(ob)) { keys.push('bests'); records += Object.keys(ob).length; }
    return { keys, records, settings };
  }
  async function scanSongs() {
    const st = await lps();
    if (!st || typeof st.keys !== 'function') return { ok: false, keys: [], bytes: 0 };
    const keys = ((await st.keys()) || []).filter((k) => typeof k === 'string' && k.startsWith('risubeat_'));
    let bytes = 0;
    for (const k of keys) { try { const v = await st.getItem(k); if (v && v.ab && v.ab.byteLength) bytes += v.ab.byteLength; } catch (e) { /* ignore */ } }
    return { ok: true, keys, bytes };
  }

  /* ---------- 지우기 (지운 뒤 다시 찾아서 확인) ---------- */
  async function delPlay() {
    const before = await scanPlay();
    if (!before.keys.length) return { kind: 'none' };
    for (const k of before.keys) { try { await R.pluginStorage.removeItem(k); } catch (e) { /* 아래에서 확인 */ } }
    const after = await scanPlay();
    return after.keys.length ? { kind: 'fail', left: after.keys.length } : { kind: 'ok', records: before.records, settings: before.settings };
  }
  async function delSongs() {
    const before = await scanSongs();
    if (!before.ok) return { kind: 'fail', why: '이 기기의 저장소를 열 수 없습니다' };
    if (!before.keys.length) return { kind: 'none' };
    const st = await lps();
    for (const k of before.keys) { try { await st.removeItem(k); } catch (e) { /* 아래에서 확인 */ } }
    const after = await scanSongs();
    return after.keys.length ? { kind: 'fail', left: after.keys.length } : { kind: 'ok', n: before.keys.length, bytes: before.bytes };
  }

  /* ---------- 화면 ---------- */
  const MB = (b) => (b / 1048576).toFixed(1) + 'MB';
  const css = `
  #rbu{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:16px;background:#05060b;color:#e6e8f2;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;
    --acc:#b44dff;--disp:"Arial Black","Segoe UI Black",Impact,system-ui,sans-serif;}
  #rbu *{box-sizing:border-box;}
  .u-card{position:relative;width:min(520px,100%);max-height:100%;overflow:auto;padding:30px 26px 22px;background:#0e0f18;border:4px solid #000;outline:2px solid rgba(255,255,255,.85);outline-offset:-9px;}
  .u-tag{position:absolute;top:10px;left:18px;padding:1px 12px;font-family:var(--disp);font-style:italic;font-weight:900;font-size:12px;color:#fff;background:var(--acc);border:2px solid #000;transform:skewX(-12deg);}
  .u-h{margin:14px 0 4px;font-family:var(--disp);font-style:italic;font-weight:900;font-size:22px;}
  .u-p{margin:0 0 14px;color:#a7aecb;font-size:13px;word-break:keep-all;}
  .u-warn{margin:0 0 16px;padding:9px 12px;border:2px solid #000;background:#2a1430;color:#f0d9ff;font-size:12.5px;word-break:keep-all;}
  .u-item{display:flex;gap:12px;align-items:flex-start;margin-bottom:10px;padding:12px 14px;background:rgba(0,0,0,.4);border:2px solid #000;cursor:pointer;}
  .u-item input{margin-top:4px;width:18px;height:18px;accent-color:var(--acc);flex:none;}
  .u-item b{display:block;font-size:14.5px;} .u-item small{display:block;color:#a7aecb;font-size:12px;word-break:keep-all;}
  .u-item .u-st{margin-top:3px;color:#fff;font-weight:700;font-size:12.5px;}
  .u-item.off{opacity:.5;cursor:default;}
  .u-btns{display:flex;gap:10px;margin-top:16px;}
  .u-btns button{flex:1;appearance:none;padding:11px 8px;font-family:var(--disp);font-style:italic;font-weight:900;font-size:14px;color:#fff;background:#1c1f2b;border:3px solid #000;box-shadow:3px 3px 0 #000;cursor:pointer;}
  .u-btns .del{background:var(--acc);} .u-btns .del.arm{background:#ff2e63;}
  .u-btns button:disabled{opacity:.45;cursor:default;}
  .u-msg{position:fixed;left:50%;top:50%;z-index:5;width:min(300px,calc(100% - 40px));padding:14px 18px 13px;transform:translate(-50%,-50%) scale(.92);opacity:0;pointer-events:none;
    background:#14161f;border:3px solid #000;outline:2px solid var(--mc,#8a8fa8);outline-offset:-7px;box-shadow:5px 5px 0 #000;text-align:center;transition:opacity .16s,transform .16s;}
  .u-msg.on{opacity:1;transform:translate(-50%,-50%) scale(1);pointer-events:auto;cursor:pointer;}
  .u-msg b{display:block;margin-bottom:4px;font-family:var(--disp);font-style:italic;font-weight:900;font-size:15px;color:var(--mc,#fff);}
  .u-msg span{display:block;font-size:12.5px;line-height:1.5;color:#d6d9e6;word-break:keep-all;white-space:pre-line;}
  .u-msg.k-ok{--mc:#3dff8f;} .u-msg.k-fail{--mc:#ff4d5e;} .u-msg.k-none{--mc:#a7aecb;}`;
  let root = null, arm = false, armT = 0, busy = false, msgT = 0;
  const chk = { play: true, songs: true };
  let found = null;

  function msg(kind, title, text) {
    const el = root.querySelector('.u-msg');
    el.className = 'u-msg k-' + kind;
    el.innerHTML = `<b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}`;
    void el.offsetWidth; el.classList.add('on');
    clearTimeout(msgT); msgT = setTimeout(() => el.classList.remove('on'), 3200);
  }
  function render() {
    const p = found && found.play, s = found && found.songs;
    const playSt = !found ? '찾는 중…' : p.keys.length ? `기록 ${p.records}개${p.settings ? ' · 설정 있음' : ''}` : '저장된 데이터 없음';
    const songSt = !found ? '찾는 중…' : !s.ok ? '이 기기의 저장소를 열 수 없음' : s.keys.length ? `파일 ${s.keys.length}개 · ${MB(s.bytes)}` : '받아 둔 파일 없음';
    const any = (chk.play || chk.songs) && !busy;
    root.querySelector('.u-body').innerHTML = `
      <label class="u-item"><input type="checkbox" data-k="play" ${chk.play ? 'checked' : ''}><div><b>플레이 기록 · 설정</b><small>계정에 저장돼 동기화됩니다. 지우면 모든 기기에서 사라집니다.</small><div class="u-st">${playSt}</div></div></label>
      <label class="u-item${s && !s.ok ? ' off' : ''}"><input type="checkbox" data-k="songs" ${chk.songs ? 'checked' : ''}><div><b>받아 둔 기본곡</b><small>이 기기에만 저장된 음원 파일입니다. 다른 기기는 그 기기에서 따로 지워야 합니다.</small><div class="u-st">${songSt}</div></div></label>
      <div class="u-btns"><button class="del${arm ? ' arm' : ''}" data-a="del" ${any ? '' : 'disabled'}>${busy ? '지우는 중…' : arm ? '한 번 더 누르면 삭제' : '선택한 데이터 삭제'}</button><button data-a="close">닫기</button></div>`;
  }
  async function rescan() { found = { play: await scanPlay(), songs: await scanSongs() }; render(); }
  async function doDelete() {
    busy = true; render();
    const lines = []; let fail = false, done = false;
    if (chk.play) {
      const r = await delPlay();
      if (r.kind === 'ok') { done = true; lines.push(`플레이 기록 · 설정 삭제 (기록 ${r.records}개)`); }
      else if (r.kind === 'none') lines.push('플레이 기록 · 설정: 지울 데이터 없음');
      else { fail = true; lines.push('플레이 기록 · 설정: 삭제 실패'); }
    }
    if (chk.songs) {
      const r = await delSongs();
      if (r.kind === 'ok') { done = true; lines.push(`받아 둔 기본곡 삭제 (파일 ${r.n}개 · ${MB(r.bytes)})`); }
      else if (r.kind === 'none') lines.push('받아 둔 기본곡: 지울 파일 없음');
      else { fail = true; lines.push('받아 둔 기본곡: 삭제 실패' + (r.why ? ` (${r.why})` : '')); }
    }
    busy = false; await rescan();
    if (fail) msg('fail', '일부를 삭제하지 못했습니다', lines.join('\n'));
    else if (done) msg('ok', '삭제했습니다', lines.join('\n'));
    else msg('none', '삭제할 데이터가 없습니다', lines.join('\n'));
  }
  async function open() {
    if (!root) {
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      root = document.createElement('div'); root.id = 'rbu';
      root.innerHTML = `<div class="u-card"><div class="u-tag">RISU-BEAT</div><div class="u-h">데이터 삭제</div>
        <p class="u-p">Risu-BEAT가 남긴 데이터만 골라서 지웁니다. 다른 플러그인의 데이터는 건드리지 않습니다.</p>
        <div class="u-warn">Risu-BEAT를 켜 둔 채로 지우면, 게임이 들고 있던 기록이 다시 저장될 수 있습니다. 먼저 플러그인 목록에서 Risu-BEAT를 삭제하거나 끈 뒤 실행해 주세요.</div>
        <div class="u-body"></div></div><div class="u-msg" role="status" aria-live="polite"></div>`;
      document.body.appendChild(root);
      root.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k) { chk[k] = e.target.checked; arm = false; render(); } });
      root.addEventListener('click', async (e) => {
        if (e.target.closest('.u-msg')) { clearTimeout(msgT); root.querySelector('.u-msg').classList.remove('on'); return; }
        const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
        if (b.dataset.a === 'close') { arm = false; try { await R.hideContainer(); } catch (er) { /* ignore */ } return; }
        if (b.dataset.a === 'del') {
          clearTimeout(armT);
          if (!arm) { arm = true; armT = setTimeout(() => { arm = false; render(); }, 3000); render(); return; }
          arm = false; await doDelete();
        }
      });
    }
    found = null; arm = false; render();
    try { await R.showContainer('fullscreen'); } catch (e) { /* ignore */ }
    await rescan();
  }

  // RisuAI 설정 화면 왼쪽 메뉴에 항목으로 넣는다
  try { await R.registerSetting('Risu-BEAT 데이터 삭제', open, '🗑️', 'html', 'risubeat-uninstaller'); }
  catch (e) { console.log('Risu-BEAT 데이터 삭제: 설정 메뉴 등록 실패 ' + ((e && e.message) || e)); }
  if (!HAS_RISU) window.__rbuOpen = open;   // 테스트용
})();
