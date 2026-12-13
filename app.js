/* Shanghai Trip – editable itinerary
 * Storage: if served by server.py → saves to trip.json (shared for everyone using the link)
 *          otherwise → saves in this browser's localStorage
 */
(() => {
  'use strict';
  const LS_KEY = 'shanghai-trip-2026';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uid = (p = 'x') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkify = (s = '') => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  const fmt = (n, d = 2) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: d });
  const TH_DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const parseDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const thDate = (dt, withDow = true) => `${withDow ? TH_DOW[dt.getDay()] + ' ' : ''}${dt.getDate()} ${TH_MON[dt.getMonth()]} ${dt.getFullYear() + 543 - 2500}`;

  let state;
  let mode = 'local';
  let view = 'overview';
  let dayIdx = 0;
  let saveTimer;

  /* ---------------- Storage ---------------- */
  function ensureExtras() {
    const ex = window.TRIP_EXTRAS || {};
    if (!Array.isArray(state.phrases)) state.phrases = clone(ex.phrases || []);
    if (!Array.isArray(state.packing)) state.packing = clone(ex.packing || []);
    if (!Array.isArray(state.shopping)) state.shopping = clone(ex.shopping || []);
    if (!Array.isArray(state.bookings)) state.bookings = clone(ex.bookings || []);
  }
  async function load() {
    try {
      const r = await fetch('api/trip', { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
        mode = 'server';
        const data = await r.json();
        state = data && data.days ? data : clone(window.DEFAULT_TRIP);
        ensureExtras();
        if (!data || !data.days) await persist();
        return;
      }
    } catch (_) { /* static hosting – fall back */ }
    mode = 'local';
    try { state = JSON.parse(localStorage.getItem(LS_KEY)); } catch (_) { state = null; }
    if (!state || !state.days) state = clone(window.DEFAULT_TRIP);
    ensureExtras();
  }
  async function persist() {
    if (mode === 'server') {
      try {
        const r = await fetch('api/trip', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
        if (!r.ok) throw new Error(r.status);
      } catch (e) { toast('⚠️ บันทึกไปเซิร์ฟเวอร์ไม่สำเร็จ'); localStorage.setItem(LS_KEY, JSON.stringify(state)); return; }
    } else {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    }
  }
  function save(msg = 'บันทึกแล้ว ✓') {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 150);
    render();
    if (msg) toast(msg);
  }

  /* ---------------- Helpers ---------------- */
  const dayDate = (i) => { const d = parseDate(state.trip.start); d.setDate(d.getDate() + i); return d; };
  const allItems = () => state.days.flatMap((d) => d.items);
  const isEditing = () => document.body.classList.contains('editing');
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800);
  }
  function findItem(id) {
    for (const d of state.days) { const i = d.items.findIndex((x) => x.id === id); if (i > -1) return { list: d.items, i, day: d }; }
    const i = state.ideas.findIndex((x) => x.id === id);
    if (i > -1) return { list: state.ideas, i, day: null };
    return null;
  }

  /* ---------------- Header & tabs ---------------- */
  function renderHeader() {
    const s = parseDate(state.trip.start), e = parseDate(state.trip.end);
    $('#tripTitle').textContent = state.trip.title;
    $('#tripDates').textContent = `${s.getDate()}–${e.getDate()} ${TH_MON[e.getMonth()]} ${e.getFullYear()}`;
    $('#tripTravelers').textContent = state.trip.travelers;
    document.title = `${state.trip.title} · ${$('#tripDates').textContent}`;
    $('#syncBadge').textContent = mode === 'server' ? '☁️ บันทึกบนเซิร์ฟเวอร์ (แชร์กันได้)' : '💾 บันทึกในเบราว์เซอร์นี้';

    // countdown to outbound departure
    const f = state.flights[0];
    const dep = f ? new Date(`${f.date}T${(f.dep || '00:00').slice(0, 5)}:00+07:00`) : s;
    const end = new Date(`${state.trip.end}T23:59:00+08:00`);
    const now = new Date();
    const cd = $('#countdown');
    if (now < dep) {
      let ms = dep - now;
      const d = Math.floor(ms / 864e5); ms -= d * 864e5;
      const h = Math.floor(ms / 36e5); ms -= h * 36e5;
      const m = Math.floor(ms / 6e4);
      cd.innerHTML = `<div class="cd"><b>${d}</b><span>วัน</span></div><div class="cd"><b>${h}</b><span>ชั่วโมง</span></div><div class="cd"><b>${m}</b><span>นาที</span></div><div class="cd" style="text-align:left"><span>จะได้บิน</span><b style="font-size:1rem">${esc(f ? f.no : '')} ✈️</b></div>`;
    } else if (now <= end) {
      const i = Math.floor((now - parseDate(state.trip.start)) / 864e5);
      cd.innerHTML = `<div class="cd"><b>Day ${i + 1}</b><span>กำลังเที่ยวอยู่! 🎉</span></div>`;
    } else cd.innerHTML = `<div class="cd"><b>จบทริปแล้ว</b><span>ไว้ไปกันใหม่ ❤️</span></div>`;
  }
  function renderTabs() {
    const tabs = [{ k: 'overview', t: 'ภาพรวม', s: 'Overview' }]
      .concat(state.days.map((d, i) => { const dt = dayDate(i); return { k: 'day' + i, t: `Day ${i + 1}`, s: `${TH_DOW[dt.getDay()]} ${dt.getDate()} ${TH_MON[dt.getMonth()]}` }; }))
      .concat([
        { k: 'map', t: 'แผนที่', s: 'Map 🗺️' },
        { k: 'phrases', t: 'จีนง่ายๆ', s: 'โชว์จอ 🗣️' },
        { k: 'packing', t: 'จัดกระเป๋า', s: `${state.packing.filter((x) => x.done).length}/${state.packing.length}` },
        { k: 'shopping', t: 'ของฝาก', s: `${state.shopping.filter((x) => x.done).length}/${state.shopping.length}` },
        { k: 'money', t: 'ค่าใช้จ่าย', s: 'Budget' },
        { k: 'tips', t: 'ทิปส์', s: `${state.tips.filter((x) => x.done).length}/${state.tips.length}` },
        { k: 'emergency', t: 'ฉุกเฉิน', s: 'SOS & จอง' },
        { k: 'ideas', t: 'ไอเดียสำรอง', s: `${state.ideas.length} ที่` },
      ]);
    const cur = view === 'day' ? 'day' + dayIdx : view;
    $('#tabs').innerHTML = tabs.map((t) => `<button class="tab ${t.k === cur ? 'active' : ''}" data-tab="${t.k}">${t.t}<small>${t.s}</small></button>`).join('');
  }
  function go(k) {
    if (k.startsWith('day')) { view = 'day'; dayIdx = +k.slice(3); } else view = k;
    render();
    window.scrollTo({ top: $('#tabs').offsetTop, behavior: 'smooth' });
  }

  /* ---------------- Overview ---------------- */
  function flightCard(f) {
    return `<div class="card flight">
      <div class="f-head"><span class="pill ${f.dir === 'ขากลับ' ? 'gold' : ''}">${esc(f.dir)} · ${thDate(parseDate(f.date))}</span>
        <button class="btn small edit-only" data-act="edit-flight" data-id="${f.id}">✏️ แก้ไข</button></div>
      <div class="f-route">
        <div><div class="code">${esc(f.from)}</div><div class="time">${esc(f.dep)}</div><div class="name">${esc(f.fromName)}</div></div>
        <div class="f-plane">${esc(f.no)}</div>
        <div class="right"><div class="code">${esc(f.to)}</div><div class="time">${esc(f.arr)}</div><div class="name">${esc(f.toName)}</div></div>
      </div>
      <div class="f-meta"><span>${esc(f.airline)}</span><span>${f.note ? esc(f.note) : 'เวลาท้องถิ่น'}</span></div>
    </div>`;
  }
  function renderOverview() {
    const h = state.hotel;
    const items = allItems(), done = items.filter((x) => x.done).length;
    $('#view-overview').innerHTML = `
      <h2 class="section">✈️ เที่ยวบิน</h2>
      <div class="grid two">${state.flights.map(flightCard).join('')}</div>

      <h2 class="section">🏨 ที่พัก <button class="btn small edit-only" data-act="edit-hotel">✏️ แก้ไข</button></h2>
      <div class="card">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start">
          <div><h3 style="margin:0">${esc(h.name)}</h3><div class="muted">${esc(h.area)}</div></div>
          <div style="text-align:right"><div class="muted">เช็คอิน ${thDate(parseDate(h.checkin))}</div><div class="muted">เช็คเอาท์ ${thDate(parseDate(h.checkout))}</div></div>
        </div>
        <div class="cn-bar">
          <span class="cn-text">🇨🇳 唯庭R酒店(南京路步行街人民广场站店)</span>
          <button type="button" class="btn-copy" data-copy="唯庭R酒店(南京路步行街人民广场站店)" title="คัดลอกชื่อจีนไปค้นหาใน Amap หรือเรียก Didi">📋 คัดลอกชื่อจีน</button>
        </div>
        ${h.note ? `<p class="item-note">${linkify(h.note)}</p>` : ''}
        <div class="links">
          ${h.amap ? `<a class="link-btn amap" href="${esc(h.amap)}" target="_blank" rel="noopener">📍 ลิงก์ Amap</a>` : ''}
          <a class="link-btn amap-search" href="https://www.amap.com/search?query=${encodeURIComponent('唯庭R酒店(南京路步行街人民广场站店)')}" target="_blank" rel="noopener">🔍 ค้นโรงแรมใน Amap</a>
        </div>
      </div>

      <h2 class="section">🗓️ แผนรายวัน <span class="muted">เช็คแล้ว ${done}/${items.length}</span></h2>
      <div class="day-list">
        ${state.days.map((d, i) => {
          const dt = dayDate(i), n = d.items.length, c = d.items.filter((x) => x.done).length;
          return `<div class="card day-row" data-tab="day${i}">
            <div class="day-num"><b>${dt.getDate()}</b><span>${TH_MON[dt.getMonth()]}</span></div>
            <div style="flex:1;min-width:0"><h4>Day ${i + 1} · ${esc(d.title)}</h4>
              <p>${TH_DOW[dt.getDay()]} · ${n} กิจกรรม</p>
              <div class="progress"><i style="width:${n ? (c / n) * 100 : 0}%"></i></div></div>
            <span style="color:var(--muted)">›</span></div>`;
        }).join('')}
      </div>
      <p class="muted" style="margin-top:14px">💡 กดปุ่ม <b>“✏️ โหมดแก้ไข”</b> ด้านบน เพื่อแก้ไข/เพิ่ม/ลบ/ย้ายกิจกรรม เที่ยวบิน ที่พัก และค่าใช้จ่าย</p>`;
  }

  /* ---------------- Day / items ---------------- */
  function itemCard(x, ctx) {
    const long = (x.note || '').split('\n').length > 5 || (x.note || '').length > 260;
    const links = [
      x.amap && `<a class="link-btn amap" href="${esc(x.amap)}" target="_blank" rel="noopener">📍 ลิงก์ Amap</a>`,
      x.cn && `<a class="link-btn amap-search" href="https://www.amap.com/search?query=${encodeURIComponent(x.cn)}" target="_blank" rel="noopener" title="ค้นหาใน Amap">🔍 ค้น Amap</a>`,
      x.tiktok && `<a class="link-btn tt" href="${esc(x.tiktok)}" target="_blank" rel="noopener">🎵 TikTok</a>`,
      ...(x.extraLinks || []).map((l, k) => `<a class="link-btn" href="${esc(l)}" target="_blank" rel="noopener">🔗 ลิงก์ ${k + 2}</a>`),
    ].filter(Boolean).join('');
    return `<div class="card item ${x.done ? 'done' : ''}" data-id="${x.id}">
      <div class="item-top">
        <div class="item-time ${x.time ? '' : 'empty'}">${esc(x.time || '—')}</div>
        <div style="flex:1;min-width:0">
          <h4 class="item-title">${esc(x.title)}</h4>
          ${x.cn ? `
            <div class="cn-bar">
              <span class="cn-text" title="ชื่อจีนสำหรับค้นหาใน Amap">🇨🇳 ${esc(x.cn)}</span>
              <button type="button" class="btn-copy" data-copy="${esc(x.cn)}" title="คัดลอกชื่อภาษาจีน">📋 คัดลอก</button>
            </div>
          ` : ''}
        </div>
        ${ctx === 'day' ? `<button class="check" data-act="toggle" title="เช็คว่าไปแล้ว">${x.done ? '✓' : ''}</button>` : ''}
      </div>
      ${x.note ? `<p class="item-note ${long ? 'clamp' : ''}">${linkify(x.note)}</p>${long ? '<button class="more" data-act="more">อ่านเพิ่ม ▾</button>' : ''}` : ''}
      ${links ? `<div class="links">${links}</div>` : ''}
      <div class="edit-bar">
        <button class="btn small" data-act="edit">✏️ แก้ไข</button>
        <button class="btn small" data-act="up" title="เลื่อนขึ้น">↑</button>
        <button class="btn small" data-act="down" title="เลื่อนลง">↓</button>
        ${ctx === 'day' ? '<button class="btn small" data-act="to-ideas">📦 ย้ายไปไอเดียสำรอง</button>' : '<button class="btn small" data-act="edit">📅 ใส่ในแผนวัน…</button>'}
        <button class="btn small danger" data-act="del">🗑 ลบ</button>
      </div>
    </div>`;
  }
  const OUTFITS = [
    'outfits/day1.jpg',
    'outfits/day2.jpg',
    'outfits/day3.jpg',
    'outfits/day4.jpg',
    'outfits/day5.jpg',
  ];
  let lbIdx = 0;
  function openOutfit(idx) {
    if (idx < 0 || idx >= OUTFITS.length) return;
    lbIdx = idx;
    const d = state.days[idx];
    const dt = dayDate(idx);
    $('#lightboxTitle').textContent = `🧥 ชุดแต่งตัว Day ${idx + 1} · ${dt.getDate()} ${TH_MON[dt.getMonth()]}${d ? ` (${d.title})` : ''}`;
    const img = $('#lightboxImg');
    img.src = OUTFITS[idx];
    img.alt = `ชุดแต่งตัว Day ${idx + 1}`;
    $('#lbCount').textContent = `Day ${idx + 1} / ${OUTFITS.length}`;
    $('#lbPrev').disabled = idx <= 0;
    $('#lbNext').disabled = idx >= OUTFITS.length - 1;
    $('#lightbox').hidden = false;
  }
  function closeLightbox() {
    const lb = $('#lightbox');
    if (lb) lb.hidden = true;
  }

  function renderDay() {
    const d = state.days[dayIdx]; if (!d) return;
    const dt = dayDate(dayIdx);
    const outfitSrc = OUTFITS[dayIdx];
    $('#view-day').innerHTML = `
      <div class="day-head">
        <div><div class="date">Day ${dayIdx + 1} · ${thDate(dt)}</div><h2>${esc(d.title)}</h2></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
          <button class="btn small edit-only" data-act="edit-day">✏️ ชื่อวัน</button>
          <button class="btn small edit-only" data-act="sort-day">⏱ เรียงตามเวลา</button>
        </div>
      </div>
      ${outfitSrc ? `
      <div class="card outfit-card" data-act="open-outfit" data-id="${dayIdx}">
        <img class="outfit-thumb" src="${outfitSrc}" alt="ชุดแต่งตัว Day ${dayIdx + 1}" loading="lazy" />
        <div class="outfit-info">
          <h4>🧥 รูปแต่งตัว Day ${dayIdx + 1}</h4>
          <p>แตะเพื่อขยายดูเต็มจอ · เลื่อนดูชุดได้ครบทั้ง 5 วัน</p>
        </div>
        <span class="pill gold">ดูรูปใหญ่ ↗</span>
      </div>` : ''}
      <div class="timeline">${d.items.length ? d.items.map((x) => itemCard(x, 'day')).join('') : '<div class="card empty">ยังไม่มีกิจกรรม</div>'}</div>
      <button class="btn add edit-only" data-act="add-item">＋ เพิ่มกิจกรรม</button>
      <div style="display:flex;justify-content:space-between;margin-top:18px">
        ${dayIdx > 0 ? `<button class="btn" data-tab="day${dayIdx - 1}">‹ Day ${dayIdx}</button>` : '<span></span>'}
        ${dayIdx < state.days.length - 1 ? `<button class="btn" data-tab="day${dayIdx + 1}">Day ${dayIdx + 2} ›</button>` : '<span></span>'}
      </div>`;
  }
  function renderIdeas() {
    $('#view-ideas').innerHTML = `
      <h2 class="section">📦 ไอเดียสำรอง / ยังไม่ได้ลงแผน</h2>
      <p class="muted" style="margin-top:-6px">ที่เที่ยวจากแผนเดิม Day 1 (ช่วงเช้า) ที่ไม่ทันเพราะเที่ยวบิน FM842 ถึงช่วงบ่าย — เข้าโหมดแก้ไขแล้วกด “ใส่ในแผนวัน…” เพื่อย้ายไปวันที่ต้องการ</p>
      <div class="timeline">${state.ideas.length ? state.ideas.map((x) => itemCard(x, 'ideas')).join('') : '<div class="card empty">ว่าง</div>'}</div>
      <button class="btn add edit-only" data-act="add-idea">＋ เพิ่มไอเดีย</button>`;
  }

  /* ---------------- Money ---------------- */
  function renderMoney() {
    const rate = Number(state.trip.rate) || 0;
    const bTotal = state.budget.reduce((a, b) => a + Number(b.amount || 0), 0);
    const eTotal = state.expenses.reduce((a, b) => a + Number(b.cny || 0), 0);
    const byPayer = {};
    state.expenses.forEach((e) => { const p = e.payer || '—'; byPayer[p] = (byPayer[p] || 0) + Number(e.cny || 0); });
    $('#view-money').innerHTML = `
      <div class="stat-row">
        <div class="card stat"><div class="label">ค่าใช้จ่ายจองล่วงหน้า (ต่อคน)</div><div class="value">฿${fmt(bTotal)}</div></div>
        <div class="card stat"><div class="label">ใช้จ่ายระหว่างทริป</div><div class="value">¥${fmt(eTotal)} <small>≈ ฿${fmt(eTotal * rate, 0)}</small></div></div>
        <div class="card stat"><div class="label">อัตราแลกเปลี่ยน <button class="icon-btn edit-only" data-act="edit-rate" style="font-size:.85rem">✏️</button></div><div class="value">฿${fmt(rate)} <small>/ ¥1</small></div></div>
      </div>

      <h2 class="section">🧾 ค่าใช้จ่ายจองล่วงหน้า (บาท/คน)</h2>
      <div class="card"><table class="tbl">
        <thead><tr><th>รายการ</th><th class="num">บาท</th><th class="act edit-only"></th></tr></thead>
        <tbody>${state.budget.map((b) => `<tr><td>${esc(b.label)}</td><td class="num">${fmt(b.amount)}</td>
          <td class="act edit-only"><button class="icon-btn" data-act="edit-budget" data-id="${b.id}">✏️</button><button class="icon-btn" data-act="del-budget" data-id="${b.id}">🗑</button></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>รวม</td><td class="num">฿${fmt(bTotal)}</td><td class="edit-only"></td></tr></tfoot>
      </table>
      <button class="btn add edit-only" style="margin-top:10px" data-act="add-budget">＋ เพิ่มรายการ</button></div>

      <h2 class="section">💴 บันทึกค่าใช้จ่ายระหว่างทริป <button class="btn small primary" data-act="add-exp">＋ เพิ่ม</button></h2>
      <div class="card">
        ${state.expenses.length ? `<table class="tbl">
          <thead><tr><th>วัน</th><th>รายการ</th><th>จ่ายโดย</th><th class="num">¥</th><th class="num">฿</th><th class="act"></th></tr></thead>
          <tbody>${state.expenses.map((e) => `<tr><td>D${Number(e.day) + 1}</td><td>${esc(e.label)}${e.split ? `<div class="muted">${esc(e.split)}</div>` : ''}</td><td>${esc(e.payer || '')}</td>
            <td class="num">${fmt(e.cny)}</td><td class="num">${fmt(e.cny * rate, 0)}</td>
            <td class="act"><button class="icon-btn" data-act="edit-exp" data-id="${e.id}">✏️</button><button class="icon-btn" data-act="del-exp" data-id="${e.id}">🗑</button></td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="3">รวม</td><td class="num">¥${fmt(eTotal)}</td><td class="num">฿${fmt(eTotal * rate, 0)}</td><td></td></tr></tfoot>
        </table>
        <div class="muted" style="margin-top:10px">${Object.entries(byPayer).map(([p, v]) => `${esc(p)} จ่ายไป ¥${fmt(v)}`).join(' · ')}</div>`
        : '<div class="empty">ยังไม่มีรายการ — กด “＋ เพิ่ม” เพื่อจดค่าใช้จ่ายระหว่างเที่ยว (ไม่ต้องเข้าโหมดแก้ไข)</div>'}
      </div>`;
  }
  function renderTips() {
    const done = state.tips.filter((t) => t.done).length;
    $('#view-tips').innerHTML = `
      <h2 class="section">📌 ทิปส์ & สิ่งที่ต้องเตรียม <span class="muted">เตรียมแล้ว ${done}/${state.tips.length}</span></h2>
      <div class="grid two">${state.tips.map((t) => `<div class="card tip ${t.done ? 'done' : ''}">
        <div style="display:flex;align-items:flex-start;gap:10px">
          <button class="check" data-act="toggle-tip" data-id="${t.id}" title="เช็คว่าเตรียมแล้ว" aria-pressed="${!!t.done}">${t.done ? '✓' : ''}</button>
          <h4 style="flex:1">${esc(t.title)}</h4>
          <span class="edit-only" style="gap:2px"><button class="icon-btn" data-act="edit-tip" data-id="${t.id}">✏️</button><button class="icon-btn" data-act="del-tip" data-id="${t.id}">🗑</button></span>
        </div>
        ${t.text ? `<p>${linkify(t.text)}</p>` : ''}
        ${t.link ? `<div class="links"><a class="link-btn ${/tiktok/.test(t.link) ? 'tt' : ''}" href="${esc(t.link)}" target="_blank" rel="noopener">${/tiktok/.test(t.link) ? '🎵 ดูวิธีใน TikTok' : '🔗 เปิดลิงก์'}</a></div>` : ''}
      </div>`).join('')}</div>
      <button class="btn add edit-only" style="margin-top:12px" data-act="add-tip">＋ เพิ่มทิปส์</button>`;
  }

  /* ---------------- Trip Map ---------------- */
  let mapDay = 'all';
  let mapPin = null;
  const MAP_DAYS = [
    { id: 'all', label: 'ทั้งหมด 5 วัน', color: '#b3202a', summary: 'กดเลือกวันด้านบน หรือแตะที่จุดหมุดเพื่อดูชื่อจีนและค้นใน Amap (โรงแรมอยู่ศูนย์กลาง Line 2 พอดี)' },
    { id: 1, label: 'Day 1 · 16 ธ.ค.', color: '#e05252', summary: 'PVG → เช็คอิน รร. → Xie Sanbao → ตลาดคริสต์มาส → ถนนหนานจิง / New World City' },
    { id: 2, label: 'Day 2 · 17 ธ.ค.', color: '#2b7de9', summary: 'North Bund → Postal/Peninsula → Rou Rou Dami → พิพิธภัณฑ์ → แต่งชุดจีน Yuyuan → Long Time Ago' },
    { id: 3, label: 'Day 3 · 18 ธ.ค.', color: '#9c56d9', summary: 'รร. → โจ๊กเช้า → Didi ไป Shanghai Disneyland เต็มวัน (08:00–21:40)' },
    { id: 4, label: 'Day 4 · 19 ธ.ค.', color: '#d9822b', summary: 'วัดหลงหัว → Wukang/Anfu → เชฟเฟย/Xintiandi → พัก รร. → Dong Sheng → IFC (Lujiazui) → The Bund' },
    { id: 5, label: 'Day 5 · 20 ธ.ค.', color: '#2f8f5b', summary: 'เช็คเอาท์ → วัด Jing\'an + Maotou → Cloud Nine + 陶陶居 (Line 2 ตรง) → รับกระเป๋า รร. → PVG' },
  ];
  const MAP_NODES = {
    hotel:     { x: 365, y: 165, label: '🏨 โรงแรมเว่ยถิง อาร์', dx: 0, dy: -16, anchor: 'middle', cn: '唯庭R酒店(南京路步行街人民广场站店)', detail: 'ศูนย์กลางทริป · ติดถนนคนเดินหนานจิง & Metro Line 2' },
    cloud9:    { x: 70,  y: 165, label: 'Cloud Nine + 陶陶居', dx: 0, dy: 20, anchor: 'middle', cn: '龙之梦城市生活中心(长宁店)', detail: 'Day 5 (13:00–16:00) · Line 2 สถานี Zhongshan Park' },
    jingan:    { x: 185, y: 165, label: 'วัด Jing\'an + Maotou', dx: 0, dy: -14, anchor: 'middle', cn: '静安寺', detail: 'Day 5 (10:30–12:30) · Line 2 สถานี Jing\'an Temple' },
    museum:    { x: 280, y: 128, label: 'พิพิธภัณฑ์ธรรมชาติ', dx: -8, dy: -12, anchor: 'end', cn: '上海自然博物馆', detail: 'Day 2 (14:00) · Line 13 Natural History Museum' },
    nwc:       { x: 335, y: 185, label: 'New World / First Dept.', dx: -6, dy: 16, anchor: 'end', cn: '上海新世界城', detail: 'Day 1 New World City (21:15) · Day 2 Long Time Ago First Dept. Store (20:00)' },
    raffles:   { x: 375, y: 196, label: 'Raffles (Rou Rou)', dx: 10, dy: 12, anchor: 'start', cn: '肉肉大米(来福士广场店)', detail: 'Day 2 (12:15) Rou Rou Dami ชั้น 6 + ชานมอาม่าชั้น 1' },
    nanjing:   { x: 440, y: 165, label: 'หนานจิง / Mosaic / Xie', dx: 0, dy: -14, anchor: 'middle', cn: '南京路步行街', detail: 'Day 1 Xie Sanbao & หนานจิง · Day 4 Dong Sheng (ห้าง Mosaic)' },
    xmas:      { x: 492, y: 126, label: '🎄 ตลาดคริสต์มาส', dx: -10, dy: -6, anchor: 'end', cn: '圆明园路步行街', detail: 'Day 1 (19:45) · ติด The Bund เดินถึงกันแค่ 200 ม.' },
    bund:      { x: 500, y: 165, label: '🌊 The Bund', dx: -8, dy: 18, anchor: 'end', cn: '上海外滩 海关大楼', detail: 'Day 4 (20:45) เดินชมไฟ/จ้างช่างภาพ · Day 1 แวะชะโงกได้' },
    north:     { x: 505, y: 48,  label: 'North Bund / Hongkou', dx: -12, dy: 4, anchor: 'end', cn: '北外滩滨江绿地', detail: 'Day 2 (09:00–09:30) ถ่ายรูปไข่สีเงิน + สะพานหงโข่ง' },
    postal:    { x: 472, y: 86,  label: 'Rei / Postal / Peninsula', dx: -12, dy: 4, anchor: 'end', cn: '上海邮政博物馆', detail: 'Day 2 (10:30–11:45) เดินเลียบคลองซูโจวต่อกันได้เลย' },
    yuyuan:    { x: 482, y: 232, label: '🏮 Yuyuan (แต่งชุดจีน)', dx: -10, dy: 5, anchor: 'end', cn: '豫园商城(2号门)', detail: 'Day 2 (16:30–19:30) แต่งชุดจีนถ่ายรูปตอนเปิดไฟ' },
    ifc:       { x: 605, y: 165, label: '🏙️ IFC Mall (Lujiazui)', dx: 0, dy: -15, anchor: 'middle', cn: '上海国金中心商场(东北门)', detail: 'Day 4 (19:30) · Line 2 จาก East Nanjing Rd แค่ 1 สถานี (~3 นาที)' },
    xintiandi: { x: 315, y: 245, label: 'Xintiandi (เชฟเฟย) + GM', dx: 0, dy: 18, anchor: 'middle', cn: '费大厨辣椒炒肉(新天地广场店)', detail: 'Day 4 (12:45–15:30) เชฟเฟย + ชานมอาม่า + Gentle Monster + Bao\'s' },
    wukang:    { x: 205, y: 235, label: 'Wukang + Anfu Rd', dx: -10, dy: 4, anchor: 'end', cn: '武康大楼', detail: 'Day 4 (09:30–12:30) Matcha, 13DE, Wiggle Wiggle, ของฝาก' },
    longhua:   { x: 175, y: 300, label: 'วัดหลงหัว', dx: 12, dy: 4, anchor: 'start', cn: '龙华寺', detail: 'Day 4 (08:00) ไหว้พระ + กินบะหมี่เจ' },
    disney:    { x: 665, y: 286, label: '🏰 Disneyland', dx: 0, dy: 18, anchor: 'middle', cn: '迪士尼地铁站3号口', detail: 'Day 3 (08:00–21:40) · Didi ~1 ชม. จาก รร.' },
    pvg:       { x: 705, y: 212, label: '✈️ สนามบิน PVG', dx: -4, dy: -14, anchor: 'end', cn: '浦东国际机场T1航站楼', detail: 'Day 1 ขาเข้า (FM842 · Maglev+Line 2) · Day 5 ขากลับ (MU547)' },
  };
  const MAP_ROUTES = {
    1: ['pvg', 'hotel', 'nanjing', 'xmas', 'nanjing', 'nwc', 'hotel'],
    2: ['hotel', 'north', 'postal', 'raffles', 'museum', 'yuyuan', 'nwc', 'hotel'],
    3: ['hotel', 'disney', 'hotel'],
    4: ['hotel', 'longhua', 'wukang', 'xintiandi', 'hotel', 'nanjing', 'ifc', 'bund', 'hotel'],
    5: ['hotel', 'jingan', 'cloud9', 'hotel', 'pvg'],
  };
  function renderMap() {
    const activeNodes = new Set(['hotel']);
    const daysToDraw = mapDay === 'all' ? [1, 2, 3, 4, 5] : [mapDay];
    const routesSvg = daysToDraw.map((dId) => {
      const dayObj = MAP_DAYS.find((x) => x.id === dId);
      const pts = MAP_ROUTES[dId];
      pts.forEach((k) => activeNodes.add(k));
      const dStr = pts.map((k, i) => `${i === 0 ? 'M' : 'L'} ${MAP_NODES[k].x},${MAP_NODES[k].y}`).join(' ');
      return `<path d="${dStr}" fill="none" stroke="${dayObj.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="${mapDay === 'all' ? '0.45' : '0.9'}" ${dId === 3 ? 'stroke-dasharray="5 4"' : ''} />`;
    }).join('');
    const pinsSvg = Object.entries(MAP_NODES).map(([k, n]) => {
      const isHit = mapDay === 'all' || activeNodes.has(k);
      const isHotel = k === 'hotel';
      let fill = '#b3202a';
      if (mapDay !== 'all' && !isHotel) fill = MAP_DAYS.find((x) => x.id === mapDay).color;
      else if (!isHotel) {
        for (const dId of [1, 2, 3, 4, 5]) { if (MAP_ROUTES[dId].includes(k)) { fill = MAP_DAYS.find((x) => x.id === dId).color; break; } }
      }
      return `<g class="map-pin" data-act="map-pin" data-id="${k}" opacity="${isHit ? '1' : '0.18'}">
        <circle cx="${n.x}" cy="${n.y}" r="${isHotel ? 8 : 5.5}" fill="${fill}" stroke="var(--card)" stroke-width="${mapPin === k ? 3 : 2}" />
        <text x="${n.x + (n.dx || 0)}" y="${n.y + (n.dy || 0)}" text-anchor="${n.anchor || 'middle'}" font-size="${isHotel ? 12.5 : 11.5}" font-weight="${isHotel ? 700 : 500}" fill="var(--ink)">${esc(n.label)}</text>
      </g>`;
    }).join('');
    const curDay = MAP_DAYS.find((x) => x.id === mapDay);
    const pinObj = mapPin ? MAP_NODES[mapPin] : null;
    $('#view-map').innerHTML = `
      <h2 class="section">🗺️ แผนที่เส้นทางทริป 5 วัน <span class="muted">เลื่อนซ้าย-ขวาได้</span></h2>
      <div class="map-filters">
        ${MAP_DAYS.map((d) => `<button class="tab ${d.id === mapDay ? 'active' : ''}" data-act="map-day" data-id="${d.id}">${d.label}</button>`).join('')}
      </div>
      <div class="map-wrap">
        <svg viewBox="0 0 760 330" class="map-svg" role="img" aria-label="แผนที่ทริปเซี่ยงไฮ้ 5 วัน">
          <text x="16" y="22" font-size="11.5" font-weight="600" fill="var(--muted)">ฝั่งผู่ซี (Puxi · เมืองเก่า/ช้อปปิ้ง)</text>
          <text x="585" y="22" font-size="11.5" font-weight="600" fill="var(--muted)">ฝั่งผู่ตง (Pudong)</text>
          <path d="M 0,118 Q 160,115 270,112 T 465,104 L 520,108" fill="none" stroke="#3b82f6" stroke-width="7" opacity="0.22" stroke-linecap="round" />
          <text x="200" y="106" font-size="11" fill="var(--muted)">คลองซูโจว</text>
          <path d="M 555,0 C 545,65 510,115 518,175 C 526,235 552,275 538,330" fill="none" stroke="#3b82f6" stroke-width="26" opacity="0.22" />
          <text x="528" y="168" font-size="11.5" font-weight="600" fill="#3b82f6" text-anchor="middle" transform="rotate(84 528 168)">แม่น้ำหวงผู่ (黄浦江)</text>
          <path d="M 65,165 L 605,165 L 705,212" fill="none" stroke="var(--green)" stroke-width="3" stroke-dasharray="6 4" opacity="0.5" />
          <text x="72" y="156" font-size="11.5" font-weight="600" fill="var(--green)">Metro Line 2 (สายสีเขียว)</text>
          <line x1="365" y1="165" x2="495" y2="165" stroke="var(--gold)" stroke-width="5" opacity="0.3" stroke-linecap="round" />
          ${routesSvg}${pinsSvg}
        </svg>
      </div>
      <div class="card map-info">
        ${pinObj ? `
          <h4>${esc(pinObj.label)}</h4>
          <p>${esc(pinObj.detail)}</p>
          <div class="cn-bar">
            <span class="cn-text">🇨🇳 ${esc(pinObj.cn)}</span>
            <button type="button" class="btn-copy" data-copy="${esc(pinObj.cn)}">📋 คัดลอก</button>
          </div>
          <div class="links"><a class="link-btn amap-search" href="https://www.amap.com/search?query=${encodeURIComponent(pinObj.cn)}" target="_blank" rel="noopener">🔍 ค้นใน Amap</a></div>
        ` : `
          <h4>${esc(curDay.label)}</h4>
          <p>${esc(curDay.summary)}</p>
        `}
      </div>`;
  }

  /* ---------------- Phrases / Packing / Shopping / Emergency ---------------- */
  let phraseCat = 'all';
  const HOTEL_TAXI_CN = '请带我去：唯庭R酒店(南京路步行街人民广场站店)';

  function openBigCard(cn, th, sub) {
    $('#bigcardTh').textContent = th || '';
    $('#bigcardCn').textContent = cn || '';
    $('#bigcardSub').textContent = sub || '';
    $('#bigcardCopy').dataset.copy = cn || '';
    $('#bigcard').hidden = false;
  }
  function closeBigCard() { $('#bigcard').hidden = true; }

  function renderPhrases() {
    const cats = [...new Set(state.phrases.map((p) => p.cat || 'ทั่วไป'))];
    const list = phraseCat === 'all' ? state.phrases : state.phrases.filter((p) => (p.cat || 'ทั่วไป') === phraseCat);
    $('#view-phrases').innerHTML = `
      <h2 class="section">🗣️ จีนเอาตัวรอด <button class="btn small primary" data-act="add-phrase">＋ เพิ่มประโยค</button></h2>
      <p class="muted" style="margin-top:-6px">แตะที่การ์ดเพื่อขยายตัวหนังสือจีนเต็มจอ ยื่นให้พนักงานหรือคนขับแท็กซี่อ่านได้เลย</p>
      <div class="card taxi-card" style="margin-bottom:14px" data-act="big-hotel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span class="pill gold">🚕 แตะโชว์คนขับแท็กซี่กลับโรงแรม</span>
          <span class="muted">แตะเพื่อขยายเต็มจอ ↗</span>
        </div>
        <div class="phrase-cn" style="margin-top:8px">${esc(HOTEL_TAXI_CN)}</div>
        <div class="muted" style="margin-top:4px">${esc(state.hotel.name)}</div>
      </div>
      <div class="map-filters">
        <button class="tab ${phraseCat === 'all' ? 'active' : ''}" data-act="phrase-cat" data-id="all">ทั้งหมด (${state.phrases.length})</button>
        ${cats.map((c) => `<button class="tab ${phraseCat === c ? 'active' : ''}" data-act="phrase-cat" data-id="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
      <div class="grid two">
        ${list.map((p) => `<div class="card phrase-card" data-act="big-phrase" data-id="${p.id}">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
            <div style="font-weight:600">${esc(p.th)}</div>
            <span class="pill">${esc(p.cat || 'ทั่วไป')}</span>
          </div>
          <div class="phrase-cn">${esc(p.cn)}</div>
          ${p.pron ? `<div class="phrase-pron">อ่านว่า: ${esc(p.pron)}</div>` : ''}
          <div class="phrase-foot">
            <button type="button" class="btn-copy" data-copy="${esc(p.cn)}">📋 คัดลอก</button>
            <span style="display:flex;gap:4px;align-items:center">
              <span class="muted" style="font-size:.75rem">แตะขยายเต็มจอ</span>
              <button type="button" class="icon-btn edit-only" data-act="edit-phrase" data-id="${p.id}">✏️</button>
              <button type="button" class="icon-btn edit-only" data-act="del-phrase" data-id="${p.id}">🗑</button>
            </span>
          </div>
        </div>`).join('')}
      </div>`;
  }

  function renderPacking() {
    const total = state.packing.length;
    const done = state.packing.filter((x) => x.done).length;
    const cats = [...new Set(state.packing.map((x) => x.cat || 'อื่นๆ'))];
    $('#view-packing').innerHTML = `
      <h2 class="section">🧳 เช็กลิสต์จัดกระเป๋า <button class="btn small primary" data-act="add-pack">＋ เพิ่มของ</button></h2>
      <div class="card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>จัดลงกระเป๋าแล้ว ${done} / ${total} รายการ</b>
          <span class="muted">${total ? Math.round((done / total) * 100) : 0}%</span>
        </div>
        <div class="progress" style="height:8px;margin-top:8px"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
      </div>
      <h2 class="section" style="margin-top:14px;font-size:1rem">🧥 รูปแต่งตัว Day 1–5 <span class="muted">แตะเพื่อขยายดูเต็มจอ</span></h2>
      <div class="outfit-grid">
        ${OUTFITS.map((src, i) => {
          const dt = dayDate(i);
          return `<button type="button" class="outfit-tile" data-act="open-outfit" data-id="${i}">
            <img src="${src}" alt="ชุดแต่งตัว Day ${i + 1}" loading="lazy" />
            <div class="outfit-tile-cap">Day ${i + 1} <span>${dt.getDate()} ${TH_MON[dt.getMonth()]}</span></div>
          </button>`;
        }).join('')}
      </div>
      ${cats.map((c) => {
        const items = state.packing.filter((x) => (x.cat || 'อื่นๆ') === c);
        const cDone = items.filter((x) => x.done).length;
        return `<h2 class="section" style="margin-top:18px;font-size:1rem">${esc(c)} <span class="muted">${cDone}/${items.length}</span></h2>
          <div class="check-list">
            ${items.map((x) => `<div class="check-row ${x.done ? 'done' : ''}">
              <button class="check" data-act="toggle-pack" data-id="${x.id}" aria-pressed="${!!x.done}">${x.done ? '✓' : ''}</button>
              <div class="check-body"><div class="check-main">${esc(x.label)}</div></div>
              <div class="check-acts">
                <button class="icon-btn" data-act="edit-pack" data-id="${x.id}">✏️</button>
                <button class="icon-btn" data-act="del-pack" data-id="${x.id}">🗑</button>
              </div>
            </div>`).join('')}
          </div>`;
      }).join('')}`;
  }

  function renderShopping() {
    const total = state.shopping.length;
    const done = state.shopping.filter((x) => x.done).length;
    $('#view-shopping').innerHTML = `
      <h2 class="section">🛍️ ลิสต์ของฝาก & ช้อปปิ้ง <button class="btn small primary" data-act="add-shop">＋ เพิ่มรายการ</button></h2>
      <div class="card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>ซื้อครบแล้ว ${done} / ${total} รายการ</b>
          <span class="muted">${total ? Math.round((done / total) * 100) : 0}%</span>
        </div>
        <div class="progress" style="height:8px;margin-top:8px"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
      </div>
      <h2 class="section" style="margin-top:14px;font-size:1rem">🧥 รูปแต่งตัว Day 1–5 <span class="muted">แตะเพื่อขยายดูเต็มจอ</span></h2>
      <div class="outfit-grid">
        ${OUTFITS.map((src, i) => {
          const dt = dayDate(i);
          return `<button type="button" class="outfit-tile" data-act="open-outfit" data-id="${i}">
            <img src="${src}" alt="ชุดแต่งตัว Day ${i + 1}" loading="lazy" />
            <div class="outfit-tile-cap">Day ${i + 1} <span>${dt.getDate()} ${TH_MON[dt.getMonth()]}</span></div>
          </button>`;
        }).join('')}
      </div>
      <div class="check-list">
        ${state.shopping.length ? state.shopping.map((x) => `<div class="check-row ${x.done ? 'done' : ''}">
          <button class="check" data-act="toggle-shop" data-id="${x.id}" aria-pressed="${!!x.done}">${x.done ? '✓' : ''}</button>
          <div class="check-body">
            <div class="check-main">${esc(x.name)} ${x.forWho ? `<span class="pill gold" style="margin-left:4px">${esc(x.forWho)}</span>` : ''}</div>
            ${x.shop ? `<div class="check-meta">📍 ${esc(x.shop)}</div>` : ''}
            ${x.note ? `<div class="check-meta">${esc(x.note)}</div>` : ''}
          </div>
          <div class="check-acts">
            <button class="icon-btn" data-act="edit-shop" data-id="${x.id}">✏️</button>
            <button class="icon-btn" data-act="del-shop" data-id="${x.id}">🗑</button>
          </div>
        </div>`).join('') : '<div class="card empty">ยังไม่มีรายการของฝาก — กด “＋ เพิ่มรายการ” ได้เลย</div>'}
      </div>`;
  }

  function renderEmergency() {
    const contacts = (window.TRIP_EXTRAS && window.TRIP_EXTRAS.emergency) || [];
    $('#view-emergency').innerHTML = `
      <h2 class="section">🚕 บัตรโชว์แท็กซี่กลับโรงแรม</h2>
      <div class="card taxi-card" data-act="big-hotel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <b>${esc(state.hotel.name)}</b>
          <span class="pill gold">แตะเพื่อขยายเต็มจอ ↗</span>
        </div>
        <div class="phrase-cn" style="margin-top:8px">${esc(HOTEL_TAXI_CN)}</div>
        <div class="links" style="margin-top:10px">
          <button type="button" class="btn-copy" data-copy="唯庭R酒店(南京路步行街人民广场站店)">📋 คัดลอกชื่อจีน รร.</button>
          ${state.hotel.amap ? `<a class="link-btn amap" href="${esc(state.hotel.amap)}" target="_blank" rel="noopener">📍 เปิดใน Amap</a>` : ''}
        </div>
      </div>

      <h2 class="section">🎫 สมุดรวมรหัสจอง (Booking Refs) <button class="btn small primary" data-act="add-bk">＋ เพิ่มรหัสจอง</button></h2>
      <div class="grid two">
        ${state.bookings.map((b) => `<div class="card">
          <div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start">
            <h4 style="margin:0">${esc(b.title)}</h4>
            <span style="display:flex;gap:2px"><button class="icon-btn" data-act="edit-bk" data-id="${b.id}">✏️</button><button class="icon-btn" data-act="del-bk" data-id="${b.id}">🗑</button></span>
          </div>
          ${b.code ? `<div class="bk-code"><span>${esc(b.code)}</span><button type="button" class="btn-copy" data-copy="${esc(b.code)}">📋</button></div>` : '<div class="muted" style="margin-top:4px">ยังไม่ได้ใส่รหัส — กด ✏️ เพื่อกรอก</div>'}
          ${b.note ? `<p class="item-note" style="margin-top:6px;font-size:.84rem">${linkify(b.note)}</p>` : ''}
        </div>`).join('')}
      </div>

      <h2 class="section">🚨 เบอร์ฉุกเฉินสำคัญในเซี่ยงไฮ้</h2>
      <div class="grid two">
        ${contacts.map((c) => `<div class="card">
          <h4 style="margin:0">${esc(c.icon)} ${esc(c.title)}</h4>
          <a class="em-phone" href="tel:${esc(c.phone)}">📞 ${esc(c.display)}</a>
          <p class="item-note" style="margin-top:6px;font-size:.84rem">${esc(c.note)}</p>
        </div>`).join('')}
      </div>`;
  }

  function render() {
    renderHeader(); renderTabs();
    $$('.view').forEach((v) => v.classList.remove('active'));
    ({ overview: renderOverview, day: renderDay, map: renderMap, phrases: renderPhrases, packing: renderPacking, shopping: renderShopping, ideas: renderIdeas, money: renderMoney, tips: renderTips, emergency: renderEmergency })[view]();
    $('#view-' + view).classList.add('active');
  }

  /* ---------------- Modal forms ---------------- */
  function openForm(title, fields, onSubmit, extraBtn) {
    $('#modalTitle').textContent = title;
    const f = $('#modalForm');
    f.innerHTML = fields.map((x) => {
      if (x.row) return `<div class="row2">${x.row.map(fieldHtml).join('')}</div>`;
      return fieldHtml(x);
    }).join('') + `<div class="modal-actions">${extraBtn ? `<button type="button" class="btn danger" data-extra style="margin-right:auto">${extraBtn.label}</button>` : ''}
      <button type="button" class="btn" data-close>ยกเลิก</button><button type="submit" class="btn primary">บันทึก</button></div>`;
    f.onsubmit = (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f).entries());
      if (onSubmit(v) !== false) closeModal();
    };
    if (extraBtn) $('[data-extra]', f).onclick = () => { if (extraBtn.fn() !== false) closeModal(); };
    $('#modal').hidden = false;
    setTimeout(() => { const first = $('input,textarea,select', f); first && first.focus(); }, 50);
  }
  function fieldHtml(x) {
    const v = esc(x.value ?? '');
    let input;
    if (x.type === 'textarea') input = `<textarea name="${x.name}" placeholder="${esc(x.ph || '')}">${v}</textarea>`;
    else if (x.type === 'select') input = `<select name="${x.name}">${x.options.map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(x.value) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
    else input = `<input name="${x.name}" type="${x.type || 'text'}" value="${v}" placeholder="${esc(x.ph || '')}" ${x.req ? 'required' : ''} ${x.step ? `step="${x.step}"` : ''} />`;
    return `<label class="field"><span>${x.label}</span>${input}</label>`;
  }
  function closeModal() { $('#modal').hidden = true; }

  const dayOptions = (withIdeas) => state.days.map((d, i) => ({ v: i, t: `Day ${i + 1} · ${thDate(dayDate(i))}` })).concat(withIdeas ? [{ v: 'ideas', t: '📦 ไอเดียสำรอง' }] : []);

  function editItem(id, targetDay) {
    const loc = id ? findItem(id) : null;
    const x = loc ? loc.list[loc.i] : { id: uid('i'), time: '', title: '', cn: '', note: '', amap: '', tiktok: '', extraLinks: [], done: false };
    const curDay = loc ? (loc.day ? state.days.indexOf(loc.day) : 'ideas') : targetDay;
    openForm(id ? 'แก้ไขกิจกรรม' : 'เพิ่มกิจกรรม', [
      { row: [{ name: 'time', label: 'เวลา', type: 'time', value: /^\d{2}:\d{2}$/.test(x.time) ? x.time : '' }, { name: 'day', label: 'วัน', type: 'select', value: curDay, options: dayOptions(true) }] },
      { name: 'title', label: 'ชื่อกิจกรรม / สถานที่', value: x.title, req: true },
      { name: 'cn', label: 'ชื่อภาษาจีน (สำหรับค้นหาใน Amap / Didi)', value: x.cn || '', ph: 'เช่น 迪士尼乐园' },
      { name: 'note', label: 'โน้ต / รายละเอียด', type: 'textarea', value: x.note },
      { name: 'amap', label: 'ลิงก์ Amap', type: 'url', value: x.amap, ph: 'https://surl.amap.com/...' },
      { name: 'tiktok', label: 'ลิงก์ TikTok', type: 'url', value: x.tiktok, ph: 'https://vt.tiktok.com/...' },
      { name: 'extra', label: 'ลิงก์อื่น ๆ (บรรทัดละ 1 ลิงก์)', type: 'textarea', value: (x.extraLinks || []).join('\n') },
    ], (v) => {
      Object.assign(x, {
        time: v.time,
        title: v.title.trim(),
        cn: (v.cn || '').trim(),
        note: v.note.trim(),
        amap: v.amap.trim(),
        tiktok: v.tiktok.trim(),
        extraLinks: v.extra.split('\n').map((s) => s.trim()).filter(Boolean)
      });
      const dest = v.day === 'ideas' ? state.ideas : state.days[+v.day].items;
      if (loc && loc.list !== dest) loc.list.splice(loc.i, 1);
      if (!loc || loc.list !== dest) {
        // insert by time if possible
        let at = dest.length;
        if (x.time) { const k = dest.findIndex((y) => y.time && y.time > x.time); if (k > -1) at = k; }
        dest.splice(at, 0, x);
      }
      save();
    }, loc ? { label: '🗑 ลบ', fn: () => { if (!confirm('ลบกิจกรรมนี้?')) return false; loc.list.splice(loc.i, 1); save('ลบแล้ว'); } } : null);
  }

  function editFlight(id) {
    const f = state.flights.find((x) => x.id === id);
    openForm(`แก้ไขเที่ยวบิน${f.dir}`, [
      { row: [{ name: 'no', label: 'เที่ยวบิน', value: f.no, req: true }, { name: 'date', label: 'วันที่', type: 'date', value: f.date }] },
      { name: 'airline', label: 'สายการบิน', value: f.airline },
      { row: [{ name: 'from', label: 'ต้นทาง (รหัส)', value: f.from }, { name: 'dep', label: 'เวลาออก', value: f.dep }] },
      { name: 'fromName', label: 'ชื่อสนามบินต้นทาง', value: f.fromName },
      { row: [{ name: 'to', label: 'ปลายทาง (รหัส)', value: f.to }, { name: 'arr', label: 'เวลาถึง', value: f.arr }] },
      { name: 'toName', label: 'ชื่อสนามบินปลายทาง', value: f.toName },
      { name: 'note', label: 'หมายเหตุ (เช่น รหัสจอง, เทอร์มินัล)', value: f.note },
    ], (v) => { Object.assign(f, v); save(); });
  }
  function editHotel() {
    const h = state.hotel;
    openForm('แก้ไขที่พัก', [
      { name: 'name', label: 'ชื่อโรงแรม', value: h.name, req: true },
      { name: 'area', label: 'ที่ตั้ง / การเดินทาง', value: h.area },
      { row: [{ name: 'checkin', label: 'เช็คอิน', type: 'date', value: h.checkin }, { name: 'checkout', label: 'เช็คเอาท์', type: 'date', value: h.checkout }] },
      { name: 'amap', label: 'ลิงก์ Amap', type: 'url', value: h.amap },
      { name: 'note', label: 'โน้ต (เช่น เบอร์โทร, ที่อยู่ภาษาจีน, รหัสจอง)', type: 'textarea', value: h.note },
    ], (v) => { Object.assign(h, v); save(); });
  }
  function editTrip() {
    const t = state.trip;
    openForm('แก้ไขข้อมูลทริป', [
      { name: 'title', label: 'ชื่อทริป', value: t.title, req: true },
      { row: [{ name: 'start', label: 'วันเริ่ม', type: 'date', value: t.start }, { name: 'end', label: 'วันสุดท้าย', type: 'date', value: t.end }] },
      { name: 'travelers', label: 'ผู้ร่วมทริป', value: t.travelers },
    ], (v) => {
      if (v.end < v.start) { alert('วันสุดท้ายต้องไม่ก่อนวันเริ่ม'); return false; }
      Object.assign(t, v);
      const n = Math.round((parseDate(t.end) - parseDate(t.start)) / 864e5) + 1;
      while (state.days.length < n) state.days.push({ id: uid('d'), title: 'วันใหม่', items: [] });
      if (state.days.length > n) {
        const extra = state.days.splice(n);
        extra.forEach((d) => state.ideas.push(...d.items));
        if (extra.some((d) => d.items.length)) alert('กิจกรรมของวันที่ถูกตัดออก ถูกย้ายไปที่ “ไอเดียสำรอง” แล้ว');
        dayIdx = Math.min(dayIdx, n - 1);
      }
      save();
    });
  }
  function editBudget(id) {
    const b = id ? state.budget.find((x) => x.id === id) : { id: uid('b'), label: '', amount: 0 };
    openForm(id ? 'แก้ไขรายการ' : 'เพิ่มรายการ', [
      { name: 'label', label: 'รายการ', value: b.label, req: true },
      { name: 'amount', label: 'จำนวนเงิน (บาท)', type: 'number', step: '0.01', value: b.amount, req: true },
    ], (v) => { b.label = v.label; b.amount = Number(v.amount); if (!id) state.budget.push(b); save(); });
  }
  function editExpense(id) {
    const e = id ? state.expenses.find((x) => x.id === id) : { id: uid('e'), day: view === 'day' ? dayIdx : 0, label: '', cny: '', payer: '', split: '' };
    const people = ['บอส', 'กิ๊ฟ'];
    if (e.payer && !people.includes(e.payer)) people.push(e.payer);
    openForm(id ? 'แก้ไขค่าใช้จ่าย' : 'เพิ่มค่าใช้จ่าย', [
      { row: [{ name: 'day', label: 'วัน', type: 'select', value: e.day, options: dayOptions(false) }, { name: 'cny', label: 'จำนวน (¥)', type: 'number', step: '0.01', value: e.cny, req: true }] },
      { name: 'label', label: 'รายการ', value: e.label, req: true, ph: 'เช่น Didi รร. → Disneyland' },
      { row: [{ name: 'payer', label: 'จ่ายโดย', type: 'select', value: e.payer, options: [{ v: '', t: '—' }].concat(people.map((p) => ({ v: p, t: p }))) }, { name: 'split', label: 'หาร', value: e.split, ph: 'เช่น หาร 2' }] },
    ], (v) => { Object.assign(e, v, { day: +v.day, cny: Number(v.cny) }); if (!id) state.expenses.push(e); save(); });
  }
  function editTip(id) {
    const t = id ? state.tips.find((x) => x.id === id) : { id: uid('t'), title: '', text: '', link: '', done: false };
    openForm(id ? 'แก้ไขทิปส์' : 'เพิ่มทิปส์', [
      { name: 'title', label: 'หัวข้อ', value: t.title, req: true },
      { name: 'text', label: 'รายละเอียด', type: 'textarea', value: t.text },
      { name: 'link', label: 'ลิงก์', type: 'url', value: t.link },
    ], (v) => { Object.assign(t, v); if (!id) state.tips.push(t); save(); });
  }
  function editPhrase(id) {
    const p = id ? state.phrases.find((x) => x.id === id) : { id: uid('ph'), cat: '🍽️ สั่งอาหาร', th: '', cn: '', pron: '' };
    const cats = ['🍽️ สั่งอาหาร', '🧋 ชานม & คาเฟ่', '🛍️ ช้อปปิ้ง', '🚕 เดินทาง & ทั่วไป'];
    if (p.cat && !cats.includes(p.cat)) cats.push(p.cat);
    openForm(id ? 'แก้ไขประโยค' : 'เพิ่มประโยคจีน', [
      { name: 'cat', label: 'หมวด', type: 'select', value: p.cat, options: cats.map((c) => ({ v: c, t: c })) },
      { name: 'th', label: 'ความหมาย (ภาษาไทย)', value: p.th, req: true, ph: 'เช่น ไม่ใส่ผงชูรส' },
      { name: 'cn', label: 'ภาษาจีน (ตัวใหญ่สำหรับโชว์)', value: p.cn, req: true, ph: 'เช่น 不要味精' },
      { name: 'pron', label: 'คำอ่านภาษาไทย (ไม่บังคับ)', value: p.pron, ph: 'เช่น ปู๋ เย่า เว่ย จิง' },
    ], (v) => { Object.assign(p, v); if (!id) state.phrases.push(p); save(); });
  }
  function editPacking(id) {
    const x = id ? state.packing.find((i) => i.id === id) : { id: uid('pk'), cat: '📄 เอกสาร & แอป', label: '', done: false };
    const cats = ['📄 เอกสาร & แอป', '🧥 เสื้อผ้าหน้าหนาว (3–10°C)', '🔌 ไอที & อุปกรณ์', '💊 ยา & ของใช้ส่วนตัว', '📦 อื่นๆ'];
    if (x.cat && !cats.includes(x.cat)) cats.push(x.cat);
    openForm(id ? 'แก้ไขรายการจัดกระเป๋า' : 'เพิ่มของลงกระเป๋า', [
      { name: 'cat', label: 'หมวดหมู่', type: 'select', value: x.cat, options: cats.map((c) => ({ v: c, t: c })) },
      { name: 'label', label: 'ชื่อสิ่งของ', value: x.label, req: true, ph: 'เช่น แว่นกันแดด / คอนแทคเลนส์' },
    ], (v) => { Object.assign(x, v); if (!id) state.packing.push(x); save(); });
  }
  function editShopping(id) {
    const x = id ? state.shopping.find((i) => i.id === id) : { id: uid('sh'), name: '', shop: '', forWho: '', note: '', done: false };
    openForm(id ? 'แก้ไขของฝาก' : 'เพิ่มรายการของฝาก / ช้อปปิ้ง', [
      { name: 'name', label: 'ชื่อสินค้า / ของฝาก', value: x.name, req: true, ph: 'เช่น ชีสเค้ก Holiland' },
      { row: [{ name: 'forWho', label: 'ซื้อฝากใคร / ของใคร', value: x.forWho, ph: 'เช่น แม่ / ออฟฟิศ / ตัวเอง' }, { name: 'shop', label: 'ซื้อที่ร้าน/ห้างไหน', value: x.shop, ph: 'เช่น Cloud Nine (Day 5)' }] },
      { name: 'note', label: 'โน้ต (ราคา / จำนวน / สี)', value: x.note, ph: 'เช่น 2 กล่อง ~40¥' },
    ], (v) => { Object.assign(x, v); if (!id) state.shopping.push(x); save(); });
  }
  function editBooking(id) {
    const b = id ? state.bookings.find((i) => i.id === id) : { id: uid('bk'), title: '', code: '', note: '' };
    openForm(id ? 'แก้ไขรหัสจอง' : 'เพิ่มรหัสจอง', [
      { name: 'title', label: 'หัวข้อ', value: b.title, req: true, ph: 'เช่น ✈️ เที่ยวบิน FM842' },
      { name: 'code', label: 'รหัสจอง / Booking Ref / เลขกรมธรรม์', value: b.code, ph: 'เช่น ABC123' },
      { name: 'note', label: 'รายละเอียดเพิ่มเติม / เบอร์โทร', type: 'textarea', value: b.note },
    ], (v) => { Object.assign(b, v); if (!id) state.bookings.push(b); save(); });
  }

  function copyText(str) {
    if (!str) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(() => {
        toast(`คัดลอก “${str}” แล้ว ✓`);
      }).catch(() => {
        copyFallback(str);
      });
    } else {
      copyFallback(str);
    }
  }
  function copyFallback(str) {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand('copy');
      toast(`คัดลอก “${str}” แล้ว ✓`);
    } catch (_) {
      prompt('กด Ctrl+C เพื่อคัดลอก:', str);
    }
    document.body.removeChild(ta);
  }

  /* ---------------- Events ---------------- */
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-close-big]') || ev.target === $('#bigcard')) return closeBigCard();
    const copyBtn = ev.target.closest('[data-copy]');
    if (copyBtn) {
      copyText(copyBtn.dataset.copy);
      return;
    }
    const tab = ev.target.closest('[data-tab]');
    if (tab) return go(tab.dataset.tab);
    if (ev.target.closest('[data-close]') || ev.target === $('#modal')) return closeModal();
    if (ev.target.closest('a')) return;
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const card = btn.closest('.item');
    const loc = card ? findItem(card.dataset.id) : null;
    const id = btn.dataset.id;
    switch (act) {
      case 'toggle': loc.list[loc.i].done = !loc.list[loc.i].done; save(null); break;
      case 'more': { const n = $('.item-note', card); const c = n.classList.toggle('clamp'); btn.textContent = c ? 'อ่านเพิ่ม ▾' : 'ย่อ ▴'; break; }
      case 'edit': editItem(card.dataset.id); break;
      case 'up': case 'down': {
        const j = loc.i + (act === 'up' ? -1 : 1);
        if (j < 0 || j >= loc.list.length) return;
        [loc.list[loc.i], loc.list[j]] = [loc.list[j], loc.list[loc.i]]; save(null); break;
      }
      case 'to-ideas': state.ideas.push(loc.list.splice(loc.i, 1)[0]); save('ย้ายไปไอเดียสำรองแล้ว'); break;
      case 'del': if (confirm('ลบกิจกรรมนี้?')) { loc.list.splice(loc.i, 1); save('ลบแล้ว'); } break;
      case 'add-item': editItem(null, dayIdx); break;
      case 'add-idea': editItem(null, 'ideas'); break;
      case 'sort-day': {
        const d = state.days[dayIdx].items;
        // stable sort: items without time stay after the previous timed item
        let last = '';
        const keyed = d.map((x, k) => { if (x.time) last = x.time; return { x, k, t: x.time || last }; });
        keyed.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.k - b.k));
        state.days[dayIdx].items = keyed.map((o) => o.x); save('เรียงตามเวลาแล้ว'); break;
      }
      case 'edit-day': {
        const d = state.days[dayIdx];
        openForm(`ชื่อของ Day ${dayIdx + 1}`, [{ name: 'title', label: 'ชื่อ/ธีมของวัน', value: d.title, req: true }], (v) => { d.title = v.title; save(); });
        break;
      }
      case 'edit-flight': editFlight(id); break;
      case 'edit-hotel': editHotel(); break;
      case 'edit-budget': editBudget(id); break;
      case 'add-budget': editBudget(); break;
      case 'del-budget': if (confirm('ลบรายการนี้?')) { state.budget = state.budget.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'add-exp': editExpense(); break;
      case 'edit-exp': editExpense(id); break;
      case 'del-exp': if (confirm('ลบรายการนี้?')) { state.expenses = state.expenses.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'edit-rate':
        openForm('อัตราแลกเปลี่ยน', [{ name: 'rate', label: '1 หยวน (¥) = ? บาท', type: 'number', step: '0.0001', value: state.trip.rate, req: true }], (v) => { state.trip.rate = Number(v.rate); save(); });
        break;
      case 'toggle-tip': {
        const t = state.tips.find((x) => x.id === id);
        if (t) { t.done = !t.done; save(null); }
        break;
      }
      case 'map-day': mapDay = id === 'all' ? 'all' : Number(id); mapPin = null; renderMap(); break;
      case 'map-pin': mapPin = id; renderMap(); break;
      case 'phrase-cat': phraseCat = id; renderPhrases(); break;
      case 'big-hotel': openBigCard(HOTEL_TAXI_CN, state.hotel.name, 'กรุณาพาไปโรงแรมนี้ (ใกล้สถานี People\'s Square · ถนนคนเดินหนานจิง)'); break;
      case 'big-phrase': {
        const p = state.phrases.find((x) => x.id === id);
        if (p) openBigCard(p.cn, p.th, p.pron ? `อ่านว่า: ${p.pron}` : '');
        break;
      }
      case 'add-phrase': editPhrase(); break;
      case 'edit-phrase': editPhrase(id); break;
      case 'del-phrase': if (confirm('ลบประโยคนี้?')) { state.phrases = state.phrases.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'toggle-pack': { const x = state.packing.find((i) => i.id === id); if (x) { x.done = !x.done; save(null); } break; }
      case 'add-pack': editPacking(); break;
      case 'edit-pack': editPacking(id); break;
      case 'del-pack': if (confirm('ลบรายการนี้?')) { state.packing = state.packing.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'toggle-shop': { const x = state.shopping.find((i) => i.id === id); if (x) { x.done = !x.done; save(null); } break; }
      case 'add-shop': editShopping(); break;
      case 'edit-shop': editShopping(id); break;
      case 'del-shop': if (confirm('ลบรายการของฝากนี้?')) { state.shopping = state.shopping.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'add-bk': editBooking(); break;
      case 'edit-bk': editBooking(id); break;
      case 'del-bk': if (confirm('ลบรหัสจองนี้?')) { state.bookings = state.bookings.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'edit-tip': editTip(id); break;
      case 'add-tip': editTip(); break;
      case 'del-tip': if (confirm('ลบทิปส์นี้?')) { state.tips = state.tips.filter((x) => x.id !== id); save('ลบแล้ว'); } break;
      case 'open-outfit': openOutfit(Number(id)); break;
    }
  });
  $('#lightbox')?.addEventListener('click', (e) => {
    if (e.target.id === 'lightbox' || e.target.closest('[data-close-lb]')) closeLightbox();
  });
  $('#lbPrev')?.addEventListener('click', () => openOutfit(lbIdx - 1));
  $('#lbNext')?.addEventListener('click', () => openOutfit(lbIdx + 1));
  $('#tripTitle').addEventListener('click', () => { if (isEditing()) editTrip(); });
  const THEME_KEY = 'shanghai-theme';
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const btn = $('#themeToggle');
    if (btn) {
      btn.textContent = dark ? '☀️' : '🌙';
      btn.setAttribute('aria-pressed', dark);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#3b080e' : '#b3202a');
  }
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  $('#themeToggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    toast(next === 'dark' ? '🌙 เปิดโหมดมืดแล้ว' : '☀️ เปิดโหมดสว่างแล้ว');
  });
  $('#editToggle').addEventListener('click', (e) => {
    const on = document.body.classList.toggle('editing');
    e.currentTarget.setAttribute('aria-pressed', on);
    e.currentTarget.textContent = on ? '✅ เสร็จสิ้น' : '✏️ โหมดแก้ไข';
    toast(on ? 'เปิดโหมดแก้ไข — กดที่ชื่อทริปเพื่อแก้วันที่ได้' : 'ปิดโหมดแก้ไข');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); closeBigCard(); closeLightbox(); }
    const lb = $('#lightbox');
    if (lb && !lb.hidden) {
      if (e.key === 'ArrowLeft') openOutfit(lbIdx - 1);
      if (e.key === 'ArrowRight') openOutfit(lbIdx + 1);
    }
  });

  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `shanghai-trip-${new Date().toISOString().slice(0, 10)}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  });
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.days || !data.trip) throw new Error('bad');
      if (!confirm('แทนที่ข้อมูลปัจจุบันด้วยไฟล์นี้?')) return;
      state = data; ensureExtras(); dayIdx = 0; save('นำเข้าข้อมูลแล้ว');
    } catch (_) { alert('ไฟล์ไม่ถูกต้อง'); }
    e.target.value = '';
  });
  $('#resetBtn').addEventListener('click', () => {
    if (!confirm('รีเซ็ตทุกอย่างกลับเป็นข้อมูลเริ่มต้น? (การแก้ไขทั้งหมดจะหายไป)')) return;
    state = clone(window.DEFAULT_TRIP); ensureExtras(); dayIdx = 0; view = 'overview'; save('รีเซ็ตแล้ว');
  });

  // keep in sync when another tab edits (local mode)
  window.addEventListener('storage', (e) => { if (mode === 'local' && e.key === LS_KEY && e.newValue) { state = JSON.parse(e.newValue); ensureExtras(); render(); } });

  load().then(() => {
    // open today's day automatically during the trip
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const i = Math.round((today - parseDate(state.trip.start)) / 864e5);
    if (i >= 0 && i < state.days.length) { view = 'day'; dayIdx = i; }
    render();
    setInterval(renderHeader, 60000);
  });
})();
