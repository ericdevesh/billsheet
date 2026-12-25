/* Invoice templates.
   Each template returns the inner HTML of one <article class="inv"> page.
   All user text goes through esc() before it reaches the markup. */
window.InvoiceTemplates = (function () {
  'use strict';

  const LIST = [
    { id: 'classic', name: 'Classic', note: 'Serif title, ruled lines' },
    { id: 'modern', name: 'Modern', note: 'Color band across the top' },
    { id: 'minimal', name: 'Minimal', note: 'Quiet and spacious' },
    { id: 'bold', name: 'Bold', note: 'Big title, amount up front' },
    { id: 'carbon', name: 'Carbon copy', note: 'Boxed bill-book form' },
  ];

  /* ---------- Text helpers ---------- */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const multiline = (s) => esc(s).replace(/\r?\n/g, '<br>');
  const has = (v) => v != null && String(v).trim() !== '';

  /* ---------- Color helpers (plain hex output so html2canvas can draw them) ---------- */
  function hexToRgb(hex) {
    let h = String(hex || '').trim().replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return [52, 48, 154];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  function mix(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    return toHex(x.map((v, i) => v + (y[i] - v) * t));
  }
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function palette(accent) {
    const a = toHex(hexToRgb(accent));
    const dark = '#14151f';
    // Darken until text in the accent reads on white (WCAG AA for body text).
    let ink = a;
    for (let t = 0.1; contrast(ink, '#ffffff') < 4.5 && t <= 1; t += 0.1) ink = mix(a, dark, t);
    return {
      accent: a,
      ink,
      text: contrast(a, '#ffffff') >= 3 ? a : ink,
      tint: mix(a, '#ffffff', 0.92),
      soft: mix(a, '#ffffff', 0.78),
      on: contrast(a, '#ffffff') >= contrast(a, dark) ? '#ffffff' : dark,
    };
  }

  /* ---------- Shared pieces ---------- */
  const ed = (ctx, key) => (ctx.edit ? ` data-edit="${esc(key)}"` : '');
  const ph = (ctx, text) => (ctx.preview ? `<span class="ph">${esc(text)}</span>` : '');
  const text = (ctx, v, placeholder) => (has(v) ? multiline(String(v).trim()) : placeholder ? ph(ctx, placeholder) : '');

  function sizedImage(ref, src, height, maxWidth, cls) {
    let h = height;
    let w = h * (ref.w && ref.h ? ref.w / ref.h : 1);
    if (w > maxWidth) { h = (h * maxWidth) / w; w = maxWidth; }
    return `<img class="${cls}" src="${esc(src)}" alt="" style="width:${w.toFixed(1)}px;height:${h.toFixed(1)}px">`;
  }

  function logo(ctx) {
    const ref = ctx.inv.business.logo;
    const src = ref && ctx.img(ref.key);
    const h = Number(ctx.inv.design.logoSize) || 64;
    if (!src) return ctx.edit ? `<div class="logo-slot" style="height:${h}px"${ed(ctx, 'logo')}>Add logo</div>` : '';
    return sizedImage(ref, src, h, 240, 'logo').replace('<img ', `<img${ed(ctx, 'logo')} `);
  }

  const bizName = (ctx) => `<div class="biz-name"${ed(ctx, 'business.name')}>${text(ctx, ctx.inv.business.name, 'Your business name')}</div>`;

  function bizLines(ctx) {
    const b = ctx.inv.business;
    const out = [];
    if (has(b.address)) out.push(multiline(b.address.trim()));
    [b.email, b.phone, b.website].forEach((v) => { if (has(v)) out.push(esc(v.trim())); });
    if (has(b.taxId)) out.push(`${esc(b.taxLabel || 'Tax ID')}: ${esc(b.taxId.trim())}`);
    const inner = out.length ? out.join('<br>') : ph(ctx, 'Address, email and phone');
    return `<div class="biz-lines"${ed(ctx, 'business.address')}>${inner}</div>`;
  }

  function client(ctx) {
    const c = ctx.inv.client;
    const out = [];
    if (has(c.address)) out.push(multiline(c.address.trim()));
    [c.email, c.phone].forEach((v) => { if (has(v)) out.push(esc(v.trim())); });
    if (has(c.taxId)) out.push(`${esc(ctx.inv.business.taxLabel || 'Tax ID')}: ${esc(c.taxId.trim())}`);
    if (has(c.placeOfSupply)) out.push(`Place of supply: ${esc(c.placeOfSupply.trim())}`);
    const lines = out.length ? out.join('<br>') : ph(ctx, 'Client address and email');
    return `<div class="client"${ed(ctx, 'client.name')}><div class="client-name">${text(ctx, c.name, 'Client name')}</div>${lines ? `<div class="client-lines">${lines}</div>` : ''}</div>`;
  }

  const number = (ctx) => (has(ctx.inv.number) ? esc(ctx.inv.number.trim()) : ph(ctx, '0001'));
  const issued = (ctx) => esc(ctx.date(ctx.inv.issueDate)) || ph(ctx, 'Date');
  const reference = (ctx) => (has(ctx.inv.reference) ? esc(ctx.inv.reference.trim()) : '');

  function metaList(ctx) {
    const L = ctx.labels;
    const rows = [
      [L.number, number(ctx), 'number'],
      ['Issue date', issued(ctx), 'issueDate'],
    ];
    if (L.dueValue || ctx.preview) rows.push([L.due, esc(L.dueValue) || ph(ctx, 'Date'), 'dueDate']);
    if (reference(ctx)) rows.push(['Reference', reference(ctx), 'reference']);
    return `<dl class="meta">${rows.map(([k, v, key]) => `<div${ed(ctx, key)}><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }

  function itemsTable(ctx, opt = {}) {
    const rows = ctx.totals.items.filter((it) => ctx.preview || has(it.description) || it.amount);
    const codes = ctx.inv.showCodes;
    const cols = 4 + (opt.numbered ? 1 : 0) + (codes ? 1 : 0);
    let body = rows.map((it, i) => {
      const lines = it.description.replace(/\s+$/, '').split(/\r?\n/);
      const name = lines.shift();
      const detail = lines.join('\n').trim();
      const desc = has(it.description)
        ? `<div class="it-name">${esc(name)}</div>${detail ? `<div class="it-detail">${multiline(detail)}</div>` : ''}`
        : ph(ctx, 'Item description');
      return `<tr class="brk"${ed(ctx, 'item:' + it.id)}>` +
        (opt.numbered ? `<td class="c-num">${i + 1}</td>` : '') +
        `<td class="c-desc">${desc}</td>` +
        (codes ? `<td class="c-code">${esc(it.code.trim())}</td>` : '') +
        `<td class="c-qty">${esc(ctx.qty(it.qty))}</td>` +
        `<td class="c-rate">${esc(ctx.rate(it.rate))}</td>` +
        `<td class="c-amt">${esc(ctx.money(it.amount))}</td></tr>`;
    }).join('');
    if (!rows.length) body = `<tr><td colspan="${cols}">&nbsp;</td></tr>`;
    return `<table class="items"${ed(ctx, 'items')}>` +
      `<colgroup>${opt.numbered ? '<col class="c-num">' : ''}<col class="c-desc">${codes ? '<col class="c-code">' : ''}<col class="c-qty"><col class="c-rate"><col class="c-amt"></colgroup>` +
      `<thead><tr>${opt.numbered ? '<th class="c-num">#</th>' : ''}<th class="c-desc">Description</th>${codes ? `<th class="c-code">${esc(ctx.labels.code)}</th>` : ''}<th class="c-qty">Qty</th><th class="c-rate">Rate</th><th class="c-amt">Amount</th></tr></thead>` +
      `<tbody>${body}</tbody></table>`;
  }

  function totals(ctx, cls = '') {
    const T = ctx.totals, L = ctx.labels, inv = ctx.inv, m = (n) => esc(ctx.money(n));
    const row = (k, v, c = '') => `<div class="tr ${c}"><span>${k}</span><span>${v}</span></div>`;
    let h = row('Subtotal', m(T.subtotal));
    if (T.discount > 0) {
      const label = inv.discount.type === 'percent' ? `Discount (${esc(ctx.pct(T.discountPct))}%)` : 'Discount';
      h += row(label, '&minus;' + m(T.discount));
    }
    T.taxes.forEach((t) => {
      if (t.blank && !ctx.preview) return; // a tax with no rate yet stays off the final copy
      h += row(`${esc(has(t.label) ? t.label.trim() : 'Tax')}${!t.blank ? ` (${esc(ctx.pct(t.rate))}%)` : ''}`, m(t.amount));
    });
    if (T.shipping > 0) h += row('Shipping', m(T.shipping));
    if (T.paid > 0) {
      h += row('Total', m(T.total), 'tr-total');
      h += row('Amount paid', '&minus;' + m(T.paid));
    }
    h += row(esc(L.balance), m(T.due), 'tr-due');
    if (L.words) h += `<div class="tr-words">${esc(L.words)}</div>`;
    return `<div class="totals brk ${cls}"${ed(ctx, 'totals')}>${h}</div>`;
  }

  function notes(ctx, cls = '') {
    const inv = ctx.inv;
    const out = [];
    const block = (key, title, body) => `<div class="note-block"${ed(ctx, key)}><div class="note-title">${title}</div><div class="note-body">${body}</div></div>`;
    if (has(inv.payment)) out.push(block('payment', 'Payment details', multiline(inv.payment.trim())));
    else if (ctx.edit) out.push(block('payment', ph(ctx, 'Payment details'), ph(ctx, 'Bank account, payment link or other ways to pay')));
    if (has(inv.notes)) out.push(block('notes', 'Notes', multiline(inv.notes.trim())));
    else if (ctx.edit) out.push(block('notes', ph(ctx, 'Notes'), ph(ctx, 'A thank-you note or your terms')));
    return out.length ? `<div class="notes ${cls}">${out.join('')}</div>` : '';
  }

  function signature(ctx, always) {
    const inv = ctx.inv;
    const ref = inv.signature;
    const src = ref && ctx.img(ref.key);
    if (!src && !has(inv.signName) && !always) return '';
    const img = src ? sizedImage(ref, src, 54, 200, 'sign-img') : '';
    return `<div class="sign brk${src ? ' has-img' : ''}"${ed(ctx, 'signName')}>${img}<div class="sign-line"></div><div class="sign-name">${has(inv.signName) ? esc(inv.signName.trim()) : 'Authorized signature'}</div></div>`;
  }

  const STAMPS = { paid: 'Paid', unpaid: 'Unpaid', overdue: 'Overdue', draft: 'Draft' };
  const stamp = (ctx) => (STAMPS[ctx.inv.status] ? `<div class="stamp stamp-${ctx.inv.status}"><span>${STAMPS[ctx.inv.status]}</span></div>` : '');

  const labelBlock = (label, value, key, ctx, valueCls = '') => (!value && !ctx.preview ? '<div></div>' : `<div${key ? ed(ctx, key) : ''}><div class="label">${esc(label)}</div><div class="${valueCls}">${value || ph(ctx, 'Date')}</div></div>`);

  /* ---------- Templates ---------- */
  function classic(ctx) {
    const L = ctx.labels;
    return `
<header class="cl-head brk">
  <div class="cl-from">${logo(ctx)}${bizName(ctx)}${bizLines(ctx)}</div>
  <div class="cl-doc"><h1 class="doc-title">${esc(L.title)}</h1>${metaList(ctx)}</div>
</header>
<section class="cl-bill brk"><div class="label">${esc(L.billTo)}</div>${client(ctx)}</section>
${itemsTable(ctx)}
<div class="cl-bottom brk">${notes(ctx) || '<div></div>'}${totals(ctx)}</div>
<div class="inv-foot">${signature(ctx)}</div>
${stamp(ctx)}`;
  }

  function modern(ctx) {
    const L = ctx.labels;
    const lg = logo(ctx);
    const ref = reference(ctx);
    return `
<header class="md-band brk">
  <div class="md-from">${lg ? `<div class="md-logo">${lg}</div>` : ''}${bizName(ctx)}${bizLines(ctx)}</div>
  <div class="md-doc"><h1 class="doc-title">${esc(L.title)}</h1><div class="md-number"${ed(ctx, 'number')}>${number(ctx)}</div></div>
</header>
<div class="md-body">
  <section class="md-info brk">
    <div><div class="label">${esc(L.billTo)}</div>${client(ctx)}</div>
    <div${ed(ctx, 'issueDate')}><div class="label">Issue date</div><div class="md-val">${issued(ctx)}</div>${ref ? `<div class="label md-gap">Reference</div><div class="md-val">${ref}</div>` : ''}</div>
    ${labelBlock(L.due, esc(L.dueValue), 'dueDate', ctx, 'md-val')}
    ${labelBlock(L.headline, esc(ctx.money(L.headlineAmount)), 'totals', ctx, 'md-amount')}
  </section>
  ${itemsTable(ctx)}
  <div class="md-bottom brk">${notes(ctx) || '<div></div>'}${totals(ctx)}</div>
  <div class="inv-foot">${signature(ctx)}</div>
</div>
${stamp(ctx)}`;
  }

  function minimal(ctx) {
    const L = ctx.labels;
    const ref = reference(ctx);
    return `
<header class="mn-head brk">
  <div>${bizName(ctx)}${bizLines(ctx)}</div>
  ${logo(ctx)}
</header>
<div class="mn-title brk"><h1 class="doc-title">${esc(L.title)}</h1><span class="mn-num"${ed(ctx, 'number')}>${number(ctx)}</span></div>
<section class="mn-info brk">
  <div><div class="label">${esc(L.billTo)}</div>${client(ctx)}</div>
  <div${ed(ctx, 'issueDate')}><div class="label">Issue date</div><div>${issued(ctx)}</div>${ref ? `<div class="label mn-gap">Reference</div><div>${ref}</div>` : ''}</div>
  ${labelBlock(L.due, esc(L.dueValue), 'dueDate', ctx)}
</section>
${itemsTable(ctx)}
${totals(ctx)}
${notes(ctx, 'mn-notes brk')}
<div class="inv-foot">${signature(ctx)}</div>
${stamp(ctx)}`;
  }

  function bold(ctx) {
    const L = ctx.labels;
    const ref = reference(ctx);
    return `
<header class="bd-top brk">
  <div class="bd-brand">${logo(ctx)}${bizName(ctx)}</div>
  ${bizLines(ctx)}
</header>
<h1 class="doc-title brk${L.title.length > 9 ? ' is-long' : ''}">${esc(L.title)}</h1>
<section class="bd-strip brk">
  ${labelBlock(L.headline, esc(ctx.money(L.headlineAmount)), 'totals', ctx, 'bd-amount')}
  ${labelBlock(L.due, esc(L.dueValue), 'dueDate', ctx, 'bd-val')}
  ${labelBlock(L.number, number(ctx), 'number', ctx, 'bd-val')}
</section>
<section class="bd-bill brk">
  <div><div class="label">${esc(L.billTo)}</div>${client(ctx)}</div>
  <div${ed(ctx, 'issueDate')}><div class="label">Issue date</div><div>${issued(ctx)}</div>${ref ? `<div class="label bd-gap">Reference</div><div>${ref}</div>` : ''}</div>
</section>
${itemsTable(ctx)}
<div class="bd-bottom brk">${notes(ctx) || '<div></div>'}${totals(ctx)}</div>
<div class="inv-foot">${signature(ctx)}</div>
${stamp(ctx)}`;
  }

  function carbon(ctx) {
    const L = ctx.labels;
    const ref = reference(ctx);
    return `
<div class="cb-frame">
  <header class="cb-head brk">
    <div class="cb-brand">${logo(ctx)}<div>${bizName(ctx)}${bizLines(ctx)}</div></div>
    <div class="cb-doc"><h1 class="doc-title">${esc(L.title)}</h1><div class="cb-no"${ed(ctx, 'number')}><span class="cb-no-label">No.</span>${number(ctx)}</div></div>
  </header>
  <section class="cb-grid brk">
    <div class="cb-cell"><div class="label">${esc(L.billTo)}</div>${client(ctx)}</div>
    <div class="cb-cell"${ed(ctx, 'issueDate')}><div class="label">Issue date</div><div class="cb-val">${issued(ctx)}</div><div class="label cb-gap">${esc(L.due)}</div><div class="cb-val">${esc(L.dueValue) || '&nbsp;'}</div></div>
    <div class="cb-cell"${ed(ctx, 'reference')}><div class="label">Reference</div><div class="cb-val">${ref || '&nbsp;'}</div></div>
  </section>
  <div class="cb-table">
    <span class="cb-rule" style="left:36px"></span>
    ${ctx.inv.showCodes ? '<span class="cb-rule" style="right:384px"></span>' : ''}
    <span class="cb-rule" style="right:300px"></span>
    <span class="cb-rule" style="right:236px"></span>
    <span class="cb-rule" style="right:124px"></span>
    ${itemsTable(ctx, { numbered: true })}
  </div>
  <div class="cb-bottom brk">
    <div class="cb-notes">${notes(ctx)}</div>
    ${totals(ctx)}
  </div>
  <div class="cb-foot brk">${signature(ctx, true)}</div>
</div>
${stamp(ctx)}`;
  }

  const TEMPLATES = { classic, modern, minimal, bold, carbon };
  const FONTS = ['grotesk', 'serif', 'geometric', 'typewriter'];

  /* ctx: { inv, totals, labels, preview, edit, paper, money, rate, qty, pct, date, img } */
  function render(ctx) {
    const d = ctx.inv.design;
    const id = TEMPLATES[d.template] ? d.template : 'classic';
    const p = palette(d.accent);
    const style = [
      `--accent:${p.accent}`, `--accent-ink:${p.ink}`, `--accent-text:${p.text}`,
      `--accent-tint:${p.tint}`, `--accent-soft:${p.soft}`, `--on-accent:${p.on}`,
      `width:${ctx.paper.w}px`, `min-height:${ctx.paper.h}px`,
    ].join(';');
    const cls = ['inv', 't-' + id];
    if (FONTS.includes(d.font)) cls.push('f-' + d.font);
    if (ctx.preview) cls.push('is-preview');
    if (ctx.edit) cls.push('is-editable');
    return `<article class="${cls.join(' ')}" style="${style}">${TEMPLATES[id](ctx)}</article>`;
  }

  return { LIST, render, palette, esc };
})();
