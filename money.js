// โปรแกรมคำนวณค่าใช้จ่าย & เคลียร์เงิน (บอส ↔ กิ๊ฟ) + นำเข้า Alipay CSV
window.TripMoney = (() => {
  const PEOPLE = ['บอส', 'กิ๊ฟ'];
  const CATS = [
    '🍜 อาหาร',
    '🚇 เดินทาง',
    '🏪 สะดวกซื้อ',
    '🛍️ ช้อปปิ้ง',
    '🎟️ กิจกรรม/ตั๋ว',
    '📦 อื่นๆ',
  ];
  const SPLIT_META = {
    equal:     { label: '⚖️ หาร 2',        short: 'หาร 2 เท่ากัน',               cls: 'sp-equal' },
    personal:  { label: '👤 ส่วนตัว',       short: 'ส่วนตัว (ไม่หาร)',             cls: 'sp-personal' },
    for_other: { label: '🎁 ออกแทน',       short: 'ออกแทนอีกคน 100%',            cls: 'sp-other' },
    settled:   { label: '✅ เคลียร์แล้ว',   short: 'ยอดที่เคลียร์แล้ว (ไม่คิดโอน)', cls: 'sp-settled' },
    custom:    { label: '✏️ กำหนดเอง',     short: 'กำหนดยอดเอง',                 cls: 'sp-custom' },
  };
  const CYCLE_ORDER = ['equal', 'personal', 'for_other', 'settled'];

  const filter = { day: 'all', payer: 'all', split: 'all' };

  function inferCat(label) {
    const s = String(label || '').toLowerCase();
    if (/maglev|metro|didi|taxi|รถไฟ|แท็กซี่|สนามบิน|地铁|滴滴|磁浮|公交/.test(s)) return '🚇 เดินทาง';
    if (/7-?eleven|7-?11|lawson|familymart|统一超商|罗森|便利/.test(s)) return '🏪 สะดวกซื้อ';
    if (/museum|disney|วัด|ตลาด|พิพิธภัณฑ์|ตั๋ว|自然博物馆|迪士尼|寺/.test(s)) return '🎟️ กิจกรรม/ตั๋ว';
    if (/บะหมี่|เครป|ปิ้งย่าง|ข้าว|ชา|กาแฟ|ขนม|บุฟเฟต์|xie|bao|pastry|heytea|coffee|面|小笼|餐饮|炭烤|自助|鲍师傅/.test(s)) return '🍜 อาหาร';
    if (/huaihai|ช้อป|ของฝาก|pop mart|miniso|wiggle|tagi|qingzhi|淮海|美容|服饰|百货/.test(s)) return '🛍️ ช้อปปิ้ง';
    return '📦 อื่นๆ';
  }

  function getCat(e) {
    return e.cat && CATS.includes(e.cat) ? e.cat : inferCat(e.label);
  }

  function getCurrency(e) {
    return e.currency === 'THB' ? 'THB' : 'CNY';
  }

  function getAmount(e) {
    if (e.currency === 'THB') return Number(e.amount ?? e.thb ?? 0) || 0;
    return Number(e.amount ?? e.cny ?? 0) || 0;
  }

  function toTHB(e, rate) {
    const amt = getAmount(e);
    return getCurrency(e) === 'THB' ? amt : amt * (Number(rate) || 0);
  }

  function toCNY(e, rate) {
    const amt = getAmount(e);
    if (getCurrency(e) === 'CNY') return amt;
    return rate ? amt / rate : 0;
  }

  function getSplitType(e) {
    if (e.splitType && SPLIT_META[e.splitType]) return e.splitType;
    if (/เคลียร์/.test(e.split || '')) return 'settled';
    if (/หาร/.test(e.split || '')) return 'equal';
    if (/ออกแทน|ให้/.test(e.split || '')) return 'for_other';
    return 'personal';
  }

  function getSharesTHB(e, rate) {
    const thb = toTHB(e, rate);
    const cur = getCurrency(e);
    const amt = getAmount(e);
    const payer = e.payer === 'กิ๊ฟ' ? 'กิ๊ฟ' : 'บอส';
    const type = getSplitType(e);

    if (type === 'equal') return { บอส: thb / 2, กิ๊ฟ: thb / 2 };
    if (type === 'personal' || type === 'settled') return payer === 'บอส' ? { บอส: thb, กิ๊ฟ: 0 } : { บอส: 0, กิ๊ฟ: thb };
    if (type === 'for_other') return payer === 'บอส' ? { บอส: 0, กิ๊ฟ: thb } : { บอส: thb, กิ๊ฟ: 0 };
    if (type === 'custom') {
      const rawBoss = Math.max(0, Math.min(amt, Number(e.bossShare ?? amt / 2) || 0));
      const bossTHB = cur === 'THB' ? rawBoss : rawBoss * (Number(rate) || 0);
      return { บอส: bossTHB, กิ๊ฟ: Math.max(0, thb - bossTHB) };
    }
    return { บอส: thb / 2, กิ๊ฟ: thb / 2 };
  }

  function computeSummary(expenses, daysCount, rate) {
    const paidTHB = { บอส: 0, กิ๊ฟ: 0 };
    const shareTHB = { บอส: 0, กิ๊ฟ: 0 };
    const byCat = {};
    const byDay = Array.from({ length: Math.max(daysCount, 1) }, () => 0);
    let preTripTHB = 0;
    let totalTHB = 0;
    let totalCNY = 0;

    expenses.forEach((e) => {
      const thb = toTHB(e, rate);
      const cny = toCNY(e, rate);
      totalTHB += thb;
      totalCNY += cny;

      const payer = e.payer === 'กิ๊ฟ' ? 'กิ๊ฟ' : 'บอส';
      paidTHB[payer] += thb;

      const sh = getSharesTHB(e, rate);
      shareTHB['บอส'] += sh['บอส'];
      shareTHB['กิ๊ฟ'] += sh['กิ๊ฟ'];

      const cat = getCat(e);
      byCat[cat] = (byCat[cat] || 0) + thb;

      const rawDay = Number(e.day);
      if (rawDay === -1) {
        preTripTHB += thb;
      } else {
        const dIdx = Math.max(0, Math.min(byDay.length - 1, rawDay || 0));
        byDay[dIdx] += thb;
      }
    });

    // net > 0 means that person overpaid and should RECEIVE money
    const bossNet = paidTHB['บอส'] - shareTHB['บอส'];
    let transfer = null;
    if (Math.abs(bossNet) >= 0.5) {
      const thb = Math.abs(bossNet);
      transfer = {
        from: bossNet > 0 ? 'กิ๊ฟ' : 'บอส',
        to: bossNet > 0 ? 'บอส' : 'กิ๊ฟ',
        thb,
        cny: rate ? thb / rate : 0,
      };
    }

    return { paidTHB, shareTHB, byCat, byDay, preTripTHB, totalTHB, totalCNY, transfer };
  }

  function buildLineSummary(state, fmt) {
    const rate = Number(state.trip.rate) || 4.6;
    const sum = computeSummary(state.expenses, state.days.length, rate);
    const lines = [
      `💰 สรุปค่าใช้จ่าย ${state.trip.title || 'Shanghai Trip'}`,
      `รวมทั้งหมด: ฿${fmt(sum.totalTHB, 0)} (≈ ¥${fmt(sum.totalCNY)}) · เรท ${rate}`,
      ``,
      `👤 สรุปรายคน:`,
      `• บอส: จ่ายไป ฿${fmt(sum.paidTHB['บอส'], 0)} | ยอดจริงของบอส ฿${fmt(sum.shareTHB['บอส'], 0)}`,
      `• กิ๊ฟ: จ่ายไป ฿${fmt(sum.paidTHB['กิ๊ฟ'], 0)} | ยอดจริงของกิ๊ฟ ฿${fmt(sum.shareTHB['กิ๊ฟ'], 0)}`,
      ``,
    ];
    if (sum.transfer) {
      lines.push(`⚖️ สรุปเคลียร์เงิน: ${sum.transfer.from} โอนให้ ${sum.transfer.to} ฿${fmt(sum.transfer.thb, 0)} (≈ ¥${fmt(sum.transfer.cny)})`);
    } else {
      lines.push(`✅ เคลียร์เงินลงตัวพอดี ไม่มีค้างโอน!`);
    }
    const catEntries = Object.entries(sum.byCat).sort((a, b) => b[1] - a[1]);
    if (catEntries.length) {
      lines.push(``, `📊 แยกตามหมวดหมู่:`);
      catEntries.forEach(([c, v]) => lines.push(`• ${c}: ฿${fmt(v, 0)} (≈ ¥${fmt(rate ? v / rate : 0)})`));
    }
    if (state.settlementCleared && state.settlementCleared.at) {
      lines.push(``, `✅ บันทึกว่าเคลียร์ยอดแล้ว (${state.settlementCleared.at})`);
    }
    return lines.join('\n');
  }

  function render(ctx) {
    const { state, esc, fmt, $, dayDate, TH_MON } = ctx;
    const rate = Number(state.trip.rate) || 4.6;
    const bTotal = state.budget.reduce((a, b) => a + Number(b.amount || 0), 0);
    const sum = computeSummary(state.expenses, state.days.length, rate);
    const cleared = state.settlementCleared;

    // Filtered expenses
    const filtered = state.expenses.filter((e) => {
      if (filter.day !== 'all' && Number(e.day) !== Number(filter.day)) return false;
      if (filter.payer !== 'all' && (e.payer || 'บอส') !== filter.payer) return false;
      if (filter.split !== 'all' && getSplitType(e) !== filter.split) return false;
      return true;
    });
    const filtTHB = filtered.reduce((a, e) => a + toTHB(e, rate), 0);
    const filtCNY = filtered.reduce((a, e) => a + toCNY(e, rate), 0);

    const catEntries = Object.entries(sum.byCat).sort((a, b) => b[1] - a[1]);
    const maxCat = catEntries.length ? catEntries[0][1] : 1;
    const maxDay = Math.max(sum.preTripTHB || 0, ...sum.byDay, 1);

    const settlementBanner = sum.transfer
      ? `<div class="settle-banner ${cleared ? 'cleared' : ''}">
          <div>
            <div class="settle-kicker">${cleared ? '✅ เคลียร์ยอดแล้ว (' + esc(cleared.at) + ')' : '⚖️ ยอดที่ต้องโอนเคลียร์'}</div>
            <div class="settle-main"><b>${esc(sum.transfer.from)}</b> โอนให้ <b>${esc(sum.transfer.to)}</b> <span class="settle-amt">฿${fmt(sum.transfer.thb, 0)}</span></div>
            <div class="settle-sub">≈ ¥${fmt(sum.transfer.cny)} (คำนวณที่เรท ฿${fmt(rate)} / ¥1)</div>
          </div>
          <div class="settle-btns">
            <button type="button" class="btn small primary" data-act="copy-money-summary">📋 คัดลอกส่ง LINE</button>
            <button type="button" class="btn small ${cleared ? '' : 'success-outline'}" data-act="toggle-settled">${cleared ? '↺ ยกเลิกเคลียร์' : '✅ เคลียร์ยอดแล้ว'}</button>
          </div>
        </div>`
      : `<div class="settle-banner cleared">
          <div>
            <div class="settle-kicker">✅ สรุปเคลียร์เงิน</div>
            <div class="settle-main">ลงตัวพอดี! ไม่มียอดค้างโอน</div>
          </div>
          <div class="settle-btns">
            <button type="button" class="btn small primary" data-act="copy-money-summary">📋 คัดลอกส่ง LINE</button>
          </div>
        </div>`;

    $('#view-money').innerHTML = `
      <div class="stat-row">
        <div class="card stat"><div class="label">ใช้จ่ายระหว่างทริปรวม</div><div class="value">฿${fmt(sum.totalTHB, 0)} <small>≈ ¥${fmt(sum.totalCNY)}</small></div></div>
        <div class="card stat"><div class="label">ค่าใช้จ่ายจองล่วงหน้า (ต่อคน)</div><div class="value">฿${fmt(bTotal, 0)}</div></div>
        <div class="card stat"><div class="label">อัตราแลกเปลี่ยน <button class="icon-btn" data-act="edit-rate" style="font-size:.85rem" title="แก้เรทเงิน">✏️</button></div><div class="value">฿${fmt(rate)} <small>/ ¥1</small></div></div>
      </div>

      <h2 class="section">⚖️ เครื่องคำนวณ & เคลียร์เงิน (บอส ↔ กิ๊ฟ)</h2>
      <div class="card settle-card">
        <div class="settle-people">
          ${PEOPLE.map((p) => {
            const paid = sum.paidTHB[p];
            const share = sum.shareTHB[p];
            const diff = paid - share;
            return `<div class="person-box">
              <div class="person-head">
                <span class="person-name">${p === 'บอส' ? '🧑 บอส' : '👩 กิ๊ฟ'}</span>
                <span class="person-diff ${diff > 0.5 ? 'pos' : diff < -0.5 ? 'neg' : ''}">${diff > 0.5 ? `+฿${fmt(diff, 0)} (รอรับคืน)` : diff < -0.5 ? `-฿${fmt(Math.abs(diff), 0)} (ต้องจ่ายเพิ่ม)` : 'พอดี'}</span>
              </div>
              <div class="person-nums">
                <div><span>จ่ายออกไป</span><b>฿${fmt(paid, 0)}</b> <small>(¥${fmt(rate ? paid / rate : 0)})</small></div>
                <div><span>ยอดจริงของตัวเอง</span><b>฿${fmt(share, 0)}</b> <small>(¥${fmt(rate ? share / rate : 0)})</small></div>
              </div>
            </div>`;
          }).join('')}
        </div>
        ${settlementBanner}
      </div>

      ${state.expenses.length ? `
      <div class="grid two money-charts">
        <div class="card">
          <h4 class="chart-title">📊 แยกตามหมวดหมู่</h4>
          <div class="bar-list">
            ${catEntries.map(([c, v]) => `<div class="bar-row">
              <div class="bar-top"><span>${esc(c)}</span><b>฿${fmt(v, 0)} <small class="muted">(¥${fmt(rate ? v / rate : 0, 0)})</small></b></div>
              <div class="bar-track"><i style="width:${Math.max(4, (v / maxCat) * 100)}%"></i></div>
            </div>`).join('')}
          </div>
        </div>
        <div class="card">
          <h4 class="chart-title">📅 แยกตามวัน</h4>
          <div class="bar-list">
            ${sum.preTripTHB > 0 ? `<div class="bar-row">
              <div class="bar-top"><span>ก่อนเดินทาง</span><b>฿${fmt(sum.preTripTHB, 0)} <small class="muted">(¥${fmt(rate ? sum.preTripTHB / rate : 0, 0)})</small></b></div>
              <div class="bar-track pre"><i style="width:${Math.max(4, (sum.preTripTHB / maxDay) * 100)}%"></i></div>
            </div>` : ''}
            ${sum.byDay.map((v, i) => {
              const dt = dayDate(i);
              return `<div class="bar-row">
                <div class="bar-top"><span>Day ${i + 1} · ${dt.getDate()} ${TH_MON[dt.getMonth()]}</span><b>฿${fmt(v, 0)} <small class="muted">(¥${fmt(rate ? v / rate : 0, 0)})</small></b></div>
                <div class="bar-track day"><i style="width:${v ? Math.max(4, (v / maxDay) * 100) : 0}%"></i></div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>` : ''}

      <h2 class="section">
        💴 รายการค่าใช้จ่ายระหว่างทริป <span class="muted">(${filtered.length}/${state.expenses.length})</span>
        <span style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn small" data-act="import-alipay">⬆️ นำเข้า Alipay CSV</button>
          <button class="btn small primary" data-act="add-exp">＋ เพิ่มรายการ</button>
        </span>
      </h2>

      <div class="card">
        <div class="money-filters">
          <div class="filter-group">
            <button type="button" class="chip ${filter.day === 'all' ? 'active' : ''}" data-act="mf-day" data-id="all">ทุกวัน</button>
            <button type="button" class="chip ${String(filter.day) === '-1' ? 'active' : ''}" data-act="mf-day" data-id="-1">ก่อนเดินทาง</button>
            ${state.days.map((_, i) => `<button type="button" class="chip ${String(filter.day) === String(i) ? 'active' : ''}" data-act="mf-day" data-id="${i}">D${i + 1}</button>`).join('')}
          </div>
          <div class="filter-group">
            <button type="button" class="chip ${filter.payer === 'all' ? 'active' : ''}" data-act="mf-payer" data-id="all">ทุกคน</button>
            ${PEOPLE.map((p) => `<button type="button" class="chip ${filter.payer === p ? 'active' : ''}" data-act="mf-payer" data-id="${p}">${p}</button>`).join('')}
          </div>
          <div class="filter-group">
            <button type="button" class="chip ${filter.split === 'all' ? 'active' : ''}" data-act="mf-split" data-id="all">ทุกวิธีหาร</button>
            ${Object.entries(SPLIT_META).map(([k, m]) => `<button type="button" class="chip ${filter.split === k ? 'active' : ''}" data-act="mf-split" data-id="${k}">${m.label}</button>`).join('')}
          </div>
        </div>
        <p class="muted" style="font-size:.78rem;margin:0 0 10px">💡 แตะที่ป้ายวิธีหาร (<b>⚖️ หาร 2</b> / <b>👤 ส่วนตัว</b> / <b>🎁 ออกแทน</b> / <b>✅ เคลียร์แล้ว</b>) เพื่อสลับอย่างรวดเร็ว หรือกด ✏️ เพื่อกำหนดยอดเอง</p>

        ${filtered.length ? `<div class="tbl-wrap"><table class="tbl money-tbl">
          <thead><tr><th>วัน</th><th>รายการ</th><th>วิธีหาร</th><th>จ่ายโดย</th><th class="num">ยอด</th><th class="num">บาท</th><th class="act"></th></tr></thead>
          <tbody>${filtered.map((e) => {
            const cur = getCurrency(e);
            const amt = getAmount(e);
            const thb = toTHB(e, rate);
            const spType = getSplitType(e);
            const sp = SPLIT_META[spType];
            const cat = getCat(e);
            const customHint = spType === 'custom'
              ? `<div class="muted" style="font-size:.72rem">บอส ${cur === 'THB' ? '฿' : '¥'}${fmt(e.bossShare || 0)} · กิ๊ฟ ${cur === 'THB' ? '฿' : '¥'}${fmt(Math.max(0, amt - (Number(e.bossShare) || 0)))}</div>`
              : '';
            const dayTag = Number(e.day) === -1
              ? '<span class="day-pill pre">ก่อนเดินทาง</span>'
              : `<span class="day-pill">D${Number(e.day) + 1}</span>`;
            return `<tr>
              <td>${dayTag}</td>
              <td>
                <div class="exp-label">${esc(e.label)}</div>
                <div class="exp-meta">${esc(cat)}</div>
              </td>
              <td>
                <button type="button" class="split-btn ${sp.cls}" data-act="cycle-split" data-id="${e.id}" title="แตะเพื่อสลับวิธีหาร">${sp.label}</button>
                ${customHint}
              </td>
              <td><span class="payer-pill ${e.payer === 'กิ๊ฟ' ? 'gift' : 'boss'}">${esc(e.payer || 'บอส')}</span></td>
              <td class="num">${cur === 'THB' ? `฿${fmt(amt)}` : `¥${fmt(amt)}`}</td>
              <td class="num"><b>฿${fmt(thb, 0)}</b></td>
              <td class="act">
                <button class="icon-btn" data-act="edit-exp" data-id="${e.id}" title="แก้ไข">✏️</button>
                <button class="icon-btn" data-act="del-exp" data-id="${e.id}" title="ลบ">🗑</button>
              </td>
            </tr>`;
          }).join('')}</tbody>
          <tfoot><tr><td colspan="4">รวมที่แสดง (${filtered.length} รายการ)</td><td class="num">¥${fmt(filtCNY)}</td><td class="num"><b>฿${fmt(filtTHB, 0)}</b></td><td></td></tr></tfoot>
        </table></div>`
        : '<div class="empty">ไม่พบรายการตามตัวกรอง — กด “＋ เพิ่มรายการ” หรือ “⬆️ นำเข้า Alipay CSV” ได้เลย</div>'}
      </div>

      <h2 class="section">🧾 ค่าใช้จ่ายจองล่วงหน้า (บาท/คน · งบประเมิน)</h2>
      <div class="card"><table class="tbl">
        <thead><tr><th>รายการ</th><th class="num">บาท</th><th class="act edit-only"></th></tr></thead>
        <tbody>${state.budget.map((b) => `<tr><td>${esc(b.label)}</td><td class="num">${fmt(b.amount)}</td>
          <td class="act edit-only"><button class="icon-btn" data-act="edit-budget" data-id="${b.id}">✏️</button><button class="icon-btn" data-act="del-budget" data-id="${b.id}">🗑</button></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>รวม</td><td class="num">฿${fmt(bTotal)}</td><td class="edit-only"></td></tr></tfoot>
      </table>
      <button class="btn add edit-only" style="margin-top:10px" data-act="add-budget">＋ เพิ่มรายการ</button></div>
    `;
  }

  function openExpenseForm(ctx, id) {
    const { state, uid, dayOptions, view, dayIdx, $, save, closeModal, esc } = ctx;
    const e = id
      ? state.expenses.find((x) => x.id === id)
      : { id: uid('e'), day: view === 'day' ? dayIdx : 0, label: '', currency: 'CNY', amount: '', cny: '', payer: 'บอส', cat: '🍜 อาหาร', splitType: 'equal', bossShare: '' };
    if (!e) return;

    const cur = getCurrency(e);
    const amt = id ? getAmount(e) : '';
    const spType = id ? getSplitType(e) : 'equal';
    const cat = id ? getCat(e) : '🍜 อาหาร';
    const bossShareVal = e.bossShare !== undefined && e.bossShare !== '' ? e.bossShare : (amt ? (Number(amt) / 2).toFixed(2) : '');

    $('#modalTitle').textContent = id ? 'แก้ไขค่าใช้จ่าย' : 'เพิ่มค่าใช้จ่าย';
    const form = $('#modalForm');
    const expDayOpts = [{ v: -1, t: 'ค่าใช้จ่ายก่อนเดินทาง' }].concat(dayOptions(false));
    form.innerHTML = `
      <div class="row2">
        <div class="field"><label>วัน</label>
          <select name="day">${expDayOpts.map((o) => `<option value="${o.v}" ${String(o.v) === String(e.day) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
        </div>
        <div class="field"><label>หมวดหมู่</label>
          <select name="cat">${CATS.map((c) => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>รายการ</label>
        <input name="label" value="${esc(e.label || '')}" placeholder="เช่น ข้าวเย็น / Didi / 7-Eleven" required />
      </div>
      <div class="row2">
        <div class="field"><label>สกุลเงิน</label>
          <select name="currency" id="expCurSel">
            <option value="CNY" ${cur === 'CNY' ? 'selected' : ''}>¥ หยวน (CNY)</option>
            <option value="THB" ${cur === 'THB' ? 'selected' : ''}>฿ บาท (THB)</option>
          </select>
        </div>
        <div class="field"><label>จำนวนเงิน</label>
          <input name="amount" id="expAmtInp" type="number" step="0.01" min="0" value="${esc(amt)}" required />
        </div>
      </div>
      <div class="row2">
        <div class="field"><label>จ่ายโดย</label>
          <select name="payer">
            ${PEOPLE.map((p) => `<option value="${p}" ${(e.payer || 'บอส') === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>วิธีหาร</label>
          <select name="splitType" id="expSplitSel">
            ${Object.entries(SPLIT_META).map(([k, m]) => `<option value="${k}" ${k === spType ? 'selected' : ''}>${m.label} (${m.short})</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field" id="customSplitWrap" style="${spType === 'custom' ? '' : 'display:none'}">
        <label id="customSplitLabel">ส่วนของ “บอส” (${cur === 'THB' ? '฿' : '¥'}) — ที่เหลือจะเป็นของกิ๊ฟอัตโนมัติ</label>
        <input name="bossShare" id="expBossShare" type="number" step="0.01" min="0" value="${esc(bossShareVal)}" placeholder="เช่น 100" />
        <div class="muted" id="customGiftPreview" style="font-size:.8rem;margin-top:4px"></div>
      </div>
      <div class="modal-actions">
        ${id ? '<button type="button" class="btn danger" id="expDelBtn" style="margin-right:auto">🗑 ลบ</button>' : ''}
        <button type="button" class="btn" data-close>ยกเลิก</button>
        <button type="submit" class="btn primary">บันทึก</button>
      </div>
    `;

    const updateCustomUI = () => {
      const isCustom = $('#expSplitSel').value === 'custom';
      $('#customSplitWrap').style.display = isCustom ? '' : 'none';
      const c = $('#expCurSel').value;
      const unit = c === 'THB' ? '฿' : '¥';
      $('#customSplitLabel').textContent = `ส่วนของ “บอส” (${unit}) — ที่เหลือจะเป็นของกิ๊ฟอัตโนมัติ`;
      const total = Number($('#expAmtInp').value) || 0;
      const boss = Math.max(0, Math.min(total, Number($('#expBossShare').value) || 0));
      const gift = Math.max(0, total - boss);
      $('#customGiftPreview').textContent = `→ บอส: ${unit}${boss.toFixed(2)} · กิ๊ฟ: ${unit}${gift.toFixed(2)}`;
    };
    $('#expSplitSel').addEventListener('change', updateCustomUI);
    $('#expCurSel').addEventListener('change', updateCustomUI);
    $('#expAmtInp').addEventListener('input', updateCustomUI);
    $('#expBossShare').addEventListener('input', updateCustomUI);
    updateCustomUI();

    $('#expDelBtn')?.addEventListener('click', () => {
      if (confirm('ลบรายการนี้?')) {
        state.expenses = state.expenses.filter((x) => x.id !== id);
        closeModal();
        save('ลบแล้ว');
      }
    });

    form.onsubmit = (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(form).entries());
      const amount = Number(v.amount) || 0;
      const currency = v.currency === 'THB' ? 'THB' : 'CNY';
      const rate = Number(state.trip.rate) || 4.6;
      const updated = {
        id: e.id,
        day: Number(v.day),
        label: v.label.trim(),
        cat: v.cat,
        currency,
        amount,
        cny: currency === 'CNY' ? amount : Number((amount / rate).toFixed(2)),
        payer: v.payer || 'บอส',
        splitType: v.splitType || 'equal',
        split: SPLIT_META[v.splitType]?.short || '',
      };
      if (updated.splitType === 'custom') {
        updated.bossShare = Math.max(0, Math.min(amount, Number(v.bossShare) || 0));
      }
      if (id) Object.assign(e, updated);
      else state.expenses.push(updated);
      state.expenses.sort((a, b) => Number(a.day) - Number(b.day));
      closeModal();
      save();
    };
    $('#modal').hidden = false;
  }

  /* ---------------- Alipay CSV Importer ---------------- */
  function parseCSVLine(line) {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function decodeAlipayBuffer(buf) {
    let text = new TextDecoder('utf-8').decode(buf);
    if (!text.includes('交易时间') || text.includes('\uFFFD')) {
      try {
        const gbk = new TextDecoder('gb18030').decode(buf);
        if (gbk.includes('交易时间')) text = gbk;
      } catch (_) {}
    }
    return text;
  }

  function mapAlipayCat(cnCat, label) {
    if (/交通/.test(cnCat)) return '🚇 เดินทาง';
    if (/餐饮/.test(cnCat)) return '🍜 อาหาร';
    if (/日用百货/.test(cnCat)) return '🏪 สะดวกซื้อ';
    if (/文化休闲/.test(cnCat)) return '🎟️ กิจกรรม/ตั๋ว';
    if (/美容|服饰|数码|购物/.test(cnCat)) return '🛍️ ช้อปปิ้ง';
    return inferCat(label);
  }

  function cleanAlipayLabel(merchant, desc) {
    if (/上海磁浮/.test(merchant)) return 'Maglev';
    if (/上海公共交通卡/.test(merchant)) {
      const m = desc.match(/上海地铁-([^-]+)-[\d- :]+-([^-]+)-/);
      return m ? `Metro (${m[1]} → ${m[2]})` : 'Metro';
    }
    if (/滴滴出行/.test(merchant)) return /预付/.test(desc) ? 'Didi' : `Didi (${desc.replace(/^滴滴快车打车-?/, '').slice(0, 24)})`;
    if (/统一超商/.test(merchant)) return '7-Eleven (统一超商)';
    if (/罗森/.test(merchant)) return `Lawson (${merchant})`;
    if (/鲍师傅/.test(merchant)) return "Bao's Pastry (鲍师傅)";
    if (/自然博物馆/.test(merchant)) return 'Shanghai Natural History Museum';
    if (/東盛|东盛/.test(merchant)) return '東盛炭烤自助料理 (ปิ้งย่าง)';
    return merchant || desc || 'รายการ Alipay';
  }

  function parseAlipayCSV(buf, state, payer) {
    const text = decodeAlipayBuffer(buf);
    const lines = text.split(/\r?\n/);
    const headerIdx = lines.findIndex((l) => l.includes('交易时间') && l.includes('金额'));
    if (headerIdx < 0) return { error: 'ไม่พบหัวตาราง Alipay CSV (ต้องมีคอลัมน์ 交易时间 และ 金额)' };

    const headers = parseCSVLine(lines[headerIdx]);
    const idx = (name) => headers.findIndex((h) => h.includes(name));
    const iTime = idx('交易时间');
    const iCat = idx('交易分类');
    const iMerch = idx('交易对方');
    const iDesc = idx('商品说明');
    const iDir = idx('收/支');
    const iAmt = idx('金额');
    const iStatus = idx('交易状态');
    const iOrder = idx('交易订单号');

    const startMs = new Date((state.trip.start || '2026-12-16') + 'T00:00:00').getTime();
    const maxDay = Math.max(0, (state.days?.length || 5) - 1);

    const spends = [];
    const refunds = {};

    for (let r = headerIdx + 1; r < lines.length; r++) {
      const raw = lines[r].trim();
      if (!raw) continue;
      const cols = parseCSVLine(raw);
      const time = cols[iTime] || '';
      if (!/^\d{4}-\d{2}-\d{2}/.test(time)) continue;
      const dir = cols[iDir] || '';
      const cat = cols[iCat] || '';
      const merch = cols[iMerch] || '';
      const desc = cols[iDesc] || '';
      const amt = parseFloat(cols[iAmt]) || 0;
      const status = cols[iStatus] || '';
      const orderId = (cols[iOrder] || '').trim();
      const baseOrder = orderId.split('_')[0];

      if (cat.includes('退款') || status.includes('退款成功') || desc.startsWith('退款-')) {
        if (baseOrder && amt > 0) refunds[baseOrder] = (refunds[baseOrder] || 0) + amt;
        continue;
      }
      if (dir !== '支出' || amt <= 0) continue;

      const dateStr = time.slice(0, 10);
      const dayDiff = Math.round((new Date(dateStr + 'T00:00:00').getTime() - startMs) / 864e5);
      const day = Math.max(0, Math.min(maxDay, isNaN(dayDiff) ? 0 : dayDiff));

      spends.push({
        time,
        day,
        baseOrder,
        rawAmt: amt,
        merchant: merch,
        desc,
        cnCat: cat,
      });
    }

    const items = spends.map((s) => {
      const ref = refunds[s.baseOrder] || 0;
      const net = Math.max(0, Number((s.rawAmt - ref).toFixed(2)));
      let label = cleanAlipayLabel(s.merchant, s.desc);
      if (ref > 0) label += ` (หักคืน ¥${ref.toFixed(2)})`;
      const cat = mapAlipayCat(s.cnCat, label);
      const isDup = state.expenses.some((ex) =>
        (ex.payer || 'บอส') === payer &&
        Math.abs(toCNY(ex, state.trip.rate || 4.6) - net) < 0.06 &&
        Math.abs(Number(ex.day) - s.day) <= 1
      );
      return { day: s.day, time: s.time, label, cat, cny: net, refund: ref, isDup };
    }).filter((x) => x.cny > 0);

    items.reverse(); // chronological order
    return { items };
  }

  function openAlipayImportModal(ctx) {
    const { state, uid, $, save, closeModal, esc, fmt, toast } = ctx;
    let parsedItems = [];
    let lastBuffer = null;

    $('#modalTitle').textContent = '⬆️ นำเข้าค่าใช้จ่ายจาก Alipay CSV';
    const form = $('#modalForm');
    form.innerHTML = `
      <div class="row2">
        <div class="field"><label>จ่ายโดย</label>
          <select name="payer" id="impPayer">
            ${PEOPLE.map((p) => `<option value="${p}">${p}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>วิธีหารเริ่มต้น</label>
          <select name="splitType" id="impSplit">
            <option value="equal">⚖️ หาร 2 เท่ากัน</option>
            <option value="personal">👤 ส่วนตัว (ไม่หาร)</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>เลือกไฟล์ Alipay CSV (รองรับทั้ง UTF-8 และ GBK จากแอป Alipay โดยตรง)</label>
        <input type="file" id="impCsvFile" accept=".csv,text/csv" required />
      </div>
      <div id="impPreview" class="imp-preview"><div class="muted">เลือกไฟล์ CSV เพื่อดูพรีวิวรายการ (ระบบจะหักยอดคืนเงินและตรวจรายการซ้ำให้อัตโนมัติ)</div></div>
      <div class="modal-actions">
        <button type="button" class="btn" data-close>ยกเลิก</button>
        <button type="submit" class="btn primary" id="impSubmitBtn" disabled>นำเข้ารายการ</button>
      </div>
    `;

    const renderPreview = () => {
      if (!lastBuffer) return;
      const payer = $('#impPayer').value;
      const res = parseAlipayCSV(lastBuffer, state, payer);
      const box = $('#impPreview');
      if (res.error) {
        parsedItems = [];
        box.innerHTML = `<div style="color:#c62828">${esc(res.error)}</div>`;
        $('#impSubmitBtn').disabled = true;
        return;
      }
      parsedItems = res.items;
      if (!parsedItems.length) {
        box.innerHTML = `<div class="muted">ไม่พบรายการรายจ่ายในไฟล์นี้</div>`;
        $('#impSubmitBtn').disabled = true;
        return;
      }
      const newCnt = parsedItems.filter((x) => !x.isDup).length;
      const dupCnt = parsedItems.length - newCnt;
      const total = parsedItems.reduce((a, x) => a + (x.isDup ? 0 : x.cny), 0);
      box.innerHTML = `
        <div class="imp-summary">พบ <b>${parsedItems.length}</b> รายการ · ใหม่ <b>${newCnt}</b> รายการ (¥${fmt(total)})${dupCnt ? ` · ข้ามซ้ำ <b>${dupCnt}</b> รายการ` : ''}</div>
        <div class="imp-list">
          ${parsedItems.map((it, i) => `<label class="imp-row ${it.isDup ? 'dup' : ''}">
            <input type="checkbox" class="imp-chk" data-idx="${i}" ${it.isDup ? '' : 'checked'} />
            <span class="day-pill">D${it.day + 1}</span>
            <span class="imp-lbl">${esc(it.label)} <small class="muted">${esc(it.cat)}</small>${it.isDup ? ' <span class="dup-tag">ซ้ำ</span>' : ''}</span>
            <b class="num">¥${fmt(it.cny)}</b>
          </label>`).join('')}
        </div>
      `;
      const updateBtn = () => {
        const checked = box.querySelectorAll('.imp-chk:checked').length;
        $('#impSubmitBtn').disabled = checked === 0;
        $('#impSubmitBtn').textContent = `นำเข้า ${checked} รายการ`;
      };
      box.querySelectorAll('.imp-chk').forEach((c) => c.addEventListener('change', updateBtn));
      updateBtn();
    };

    $('#impCsvFile').addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { lastBuffer = reader.result; renderPreview(); };
      reader.readAsArrayBuffer(file);
    });
    $('#impPayer').addEventListener('change', renderPreview);

    form.onsubmit = (ev) => {
      ev.preventDefault();
      const payer = $('#impPayer').value || 'บอส';
      const splitType = $('#impSplit').value || 'equal';
      const checkedIdxs = [...$('#impPreview').querySelectorAll('.imp-chk:checked')].map((c) => Number(c.dataset.idx));
      if (!checkedIdxs.length) return;
      checkedIdxs.forEach((i) => {
        const it = parsedItems[i];
        state.expenses.push({
          id: uid('e'),
          day: it.day,
          label: it.label,
          cat: it.cat,
          currency: 'CNY',
          amount: it.cny,
          cny: it.cny,
          payer,
          splitType,
          split: SPLIT_META[splitType]?.short || '',
        });
      });
      state.expenses.sort((a, b) => Number(a.day) - Number(b.day));
      closeModal();
      save(`นำเข้า ${checkedIdxs.length} รายการของ${payer}แล้ว ✓`);
    };
    $('#modal').hidden = false;
  }

  function handleAction(act, id, ctx) {
    const { state, save, copyText, fmt, toast } = ctx;
    switch (act) {
      case 'mf-day': filter.day = id; render(ctx); return true;
      case 'mf-payer': filter.payer = id; render(ctx); return true;
      case 'mf-split': filter.split = id; render(ctx); return true;
      case 'cycle-split': {
        const e = state.expenses.find((x) => x.id === id);
        if (!e) return true;
        const cur = getSplitType(e);
        if (cur === 'custom') {
          openExpenseForm(ctx, id);
          return true;
        }
        const next = CYCLE_ORDER[(CYCLE_ORDER.indexOf(cur) + 1) % CYCLE_ORDER.length];
        e.splitType = next;
        e.split = SPLIT_META[next].short;
        save(`เปลี่ยนเป็น “${SPLIT_META[next].label}” แล้ว`);
        return true;
      }
      case 'copy-money-summary':
        copyText(buildLineSummary(state, fmt));
        return true;
      case 'toggle-settled': {
        if (state.settlementCleared) {
          delete state.settlementCleared;
          save('ยกเลิกสถานะเคลียร์ยอดแล้ว');
        } else {
          const now = new Date();
          const at = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          state.settlementCleared = { at };
          save('✅ บันทึกว่าเคลียร์ยอดแล้ว');
        }
        return true;
      }
      case 'add-exp': openExpenseForm(ctx); return true;
      case 'edit-exp': openExpenseForm(ctx, id); return true;
      case 'import-alipay': openAlipayImportModal(ctx); return true;
      default: return false;
    }
  }

  return { render, handleAction, openExpenseForm };
})();
