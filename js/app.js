/* Billsheet: invoice editor, local storage and PDF export.
   Everything runs in the browser; nothing is sent to a server. */
(function () {
  'use strict';

  const APP_NAME = 'Billsheet';
  const STORE_KEY = 'billsheet:v1';
  const Tpl = window.InvoiceTemplates;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = Tpl.esc;
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const has = (v) => v != null && String(v).trim() !== '';
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isNarrow = () => window.matchMedia('(max-width: 900px)').matches;

  /* ---------- Locale-aware defaults ---------- */
  const LOCALE = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';

  const TZ_REGION = {
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'Europe/Dublin': 'IE',
    'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
    'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP', 'Asia/Singapore': 'SG',
    'Asia/Kuala_Lumpur': 'MY', 'Asia/Manila': 'PH', 'Asia/Jakarta': 'ID', 'Asia/Bangkok': 'TH',
    'Asia/Tokyo': 'JP', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Asia/Seoul': 'KR',
    'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Accra': 'GH', 'Africa/Johannesburg': 'ZA',
    'Africa/Cairo': 'EG', 'Pacific/Auckland': 'NZ', 'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE',
    'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Warsaw': 'PL', 'Europe/Istanbul': 'TR',
    'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX', 'America/Toronto': 'CA',
    'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  };
  const REGION = (() => {
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* ignore */ }
    if (TZ_REGION[tz]) return TZ_REGION[tz];
    if (tz.startsWith('Australia/')) return 'AU';
    let fromLocale = '';
    try { fromLocale = new Intl.Locale(LOCALE).maximize().region || ''; } catch (e) {
      const m = /[-_]([A-Za-z]{2})\b/.exec(LOCALE); fromLocale = m ? m[1].toUpperCase() : '';
    }
    if (tz.startsWith('Europe/') && !['GB', 'IE', 'CH', 'SE', 'NO', 'DK', 'PL', 'TR'].includes(fromLocale)) return 'EU';
    return fromLocale || 'US';
  })();

  const CURRENCIES = [
    ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['INR', 'Indian rupee'],
    ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['NZD', 'New Zealand dollar'],
    ['SGD', 'Singapore dollar'], ['AED', 'UAE dirham'], ['SAR', 'Saudi riyal'], ['ZAR', 'South African rand'],
    ['NGN', 'Nigerian naira'], ['KES', 'Kenyan shilling'], ['GHS', 'Ghanaian cedi'], ['EGP', 'Egyptian pound'],
    ['PKR', 'Pakistani rupee'], ['BDT', 'Bangladeshi taka'], ['LKR', 'Sri Lankan rupee'], ['NPR', 'Nepalese rupee'],
    ['MYR', 'Malaysian ringgit'], ['PHP', 'Philippine peso'], ['IDR', 'Indonesian rupiah'], ['THB', 'Thai baht'],
    ['JPY', 'Japanese yen'], ['CNY', 'Chinese yuan'], ['HKD', 'Hong Kong dollar'], ['KRW', 'South Korean won'],
    ['CHF', 'Swiss franc'], ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'], ['DKK', 'Danish krone'],
    ['PLN', 'Polish zloty'], ['TRY', 'Turkish lira'], ['BRL', 'Brazilian real'], ['MXN', 'Mexican peso'],
  ];
  const REGION_CURRENCY = {
    US: 'USD', GB: 'GBP', IN: 'INR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', AE: 'AED', SA: 'SAR',
    ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', EG: 'EGP', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
    MY: 'MYR', PH: 'PHP', ID: 'IDR', TH: 'THB', JP: 'JPY', CN: 'CNY', HK: 'HKD', KR: 'KRW', CH: 'CHF',
    SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', TR: 'TRY', BR: 'BRL', MX: 'MXN', EU: 'EUR', IE: 'EUR',
    DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR',
  };
  const DEFAULT_CURRENCY = REGION_CURRENCY[REGION] || 'USD';
  const DEFAULT_PAPER = ['US', 'CA', 'MX', 'PH'].includes(REGION) ? 'letter' : 'a4';
  const TAX_ID_LABEL = {
    IN: 'GSTIN', GB: 'VAT no.', IE: 'VAT no.', EU: 'VAT no.', AE: 'TRN', SA: 'VAT no.', ZA: 'VAT no.',
    AU: 'ABN', NZ: 'GST no.', SG: 'GST reg. no.', CA: 'GST/HST no.', PK: 'NTN',
  }[REGION] || 'Tax ID';
  const TAX_NAME = {
    IN: 'GST', AU: 'GST', NZ: 'GST', SG: 'GST', CA: 'GST', MY: 'SST', US: 'Sales tax',
    GB: 'VAT', IE: 'VAT', EU: 'VAT', AE: 'VAT', SA: 'VAT', ZA: 'VAT', NG: 'VAT', KE: 'VAT', EG: 'VAT',
    PH: 'VAT', TH: 'VAT', TR: 'VAT', CH: 'VAT', SE: 'VAT', NO: 'VAT', DK: 'VAT', PL: 'VAT',
  }[REGION] || 'Tax';

  const PAPERS = {
    a4: { w: 794, h: 1123, mmW: 210, mmH: 297, css: 'A4' },
    letter: { w: 816, h: 1056, mmW: 215.9, mmH: 279.4, css: 'letter' },
  };

  const DOC_TYPES = {
    invoice: { title: 'Invoice', number: 'Invoice no.', due: 'Due date', balance: 'Balance due', billTo: 'Bill to' },
    tax: { title: 'Tax Invoice', number: 'Invoice no.', due: 'Due date', balance: 'Balance due', billTo: 'Bill to' },
    proforma: { title: 'Proforma Invoice', number: 'Proforma no.', due: 'Valid until', balance: 'Total', billTo: 'Bill to' },
    quote: { title: 'Quote', number: 'Quote no.', due: 'Valid until', balance: 'Total', billTo: 'Prepared for' },
    estimate: { title: 'Estimate', number: 'Estimate no.', due: 'Valid until', balance: 'Total', billTo: 'Prepared for' },
    receipt: { title: 'Receipt', number: 'Receipt no.', due: 'Paid on', balance: 'Balance', billTo: 'Received from' },
  };
  const isInvoiceType = (t) => t === 'invoice' || t === 'tax';
  const TERMS = [0, 7, 14, 15, 30, 45, 60];

  const SWATCHES = [
    ['#34309a', 'Carbon violet'], ['#1f3a5f', 'Navy'], ['#0f6b6b', 'Teal'], ['#2f6b3a', 'Forest'],
    ['#8c2f39', 'Oxblood'], ['#b4451f', 'Rust'], ['#6b2e6b', 'Plum'], ['#2e3036', 'Graphite'],
  ];

  const ICON = {
    upload: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5m0 0-4 4m4-4 4 4M5 19h14"/></svg>',
    up: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    x: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    check: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };

  /* ---------- Formatting ---------- */
  const moneyFormatters = {};
  function money(n, cur) {
    if (!moneyFormatters[cur]) {
      const loc = cur === 'INR' ? 'en-IN' : LOCALE;
      try { moneyFormatters[cur] = new Intl.NumberFormat(loc, { style: 'currency', currency: cur }); }
      catch (e) { moneyFormatters[cur] = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    }
    return moneyFormatters[cur].format(round(n) + 0);
  }
  const qtyFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });
  const pctFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });
  const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
  const parseISO = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fmtDate = (s) => { const d = parseISO(s); return d ? dateFmt.format(d) : ''; };
  const addDays = (s, n) => { const d = parseISO(s) || new Date(); d.setDate(d.getDate() + n); return toISO(d); };
  const todayISO = () => toISO(new Date());

  /* ---------- Invoice model ---------- */
  const blankItem = () => ({ id: uid(), description: '', qty: '1', rate: '' });

  function blankInvoice() {
    const today = todayISO();
    return {
      id: uid(), touched: false, createdAt: Date.now(), updatedAt: Date.now(),
      docType: 'invoice', number: 'INV-0001', issueDate: today, terms: '14', dueDate: addDays(today, 14), reference: '',
      currency: DEFAULT_CURRENCY,
      business: { name: '', email: '', phone: '', address: '', website: '', taxLabel: TAX_ID_LABEL, taxId: '', logo: null },
      client: { name: '', email: '', phone: '', address: '', taxId: '' },
      items: [blankItem()],
      discount: { type: 'percent', value: '' },
      taxes: [], shipping: '', paid: '',
      payment: '', notes: '', signature: null, signName: '',
      status: 'none',
      design: { template: 'classic', accent: '#34309a', font: 'default', paper: DEFAULT_PAPER, logoSize: 64 },
    };
  }

  function normalize(raw) {
    const d = blankInvoice();
    const out = Object.assign(d, raw);
    out.business = Object.assign(blankInvoice().business, raw.business);
    out.client = Object.assign(blankInvoice().client, raw.client);
    out.discount = Object.assign({ type: 'percent', value: '' }, raw.discount);
    out.design = Object.assign(blankInvoice().design, raw.design);
    out.items = (Array.isArray(raw.items) && raw.items.length ? raw.items : [blankItem()]).map((it) => Object.assign(blankItem(), it));
    out.taxes = (Array.isArray(raw.taxes) ? raw.taxes : []).map((t) => Object.assign({ id: uid(), label: TAX_NAME, rate: '' }, t));
    return out;
  }

  function compute(i) {
    const items = i.items.map((it) => {
      const qty = num(it.qty), rate = num(it.rate);
      return { id: it.id, description: it.description || '', qty, rate, amount: round(qty * rate) };
    });
    const subtotal = round(items.reduce((s, it) => s + it.amount, 0));
    const dv = Math.max(0, num(i.discount.value));
    const discount = round(i.discount.type === 'percent' ? (subtotal * Math.min(dv, 100)) / 100 : Math.min(dv, Math.max(subtotal, 0)));
    const taxable = subtotal - discount;
    const taxes = i.taxes.map((t) => ({ label: t.label, rate: num(t.rate), amount: round((taxable * num(t.rate)) / 100) }));
    const taxTotal = taxes.reduce((s, t) => s + t.amount, 0);
    const shipping = Math.max(0, num(i.shipping));
    const total = round(taxable + taxTotal + shipping);
    const paid = Math.max(0, num(i.paid));
    return { items, subtotal, discount, taxable, taxes, taxTotal, shipping, total, paid, due: round(total - paid) };
  }

  function labelsFor(i, T) {
    const d = DOC_TYPES[i.docType] || DOC_TYPES.invoice;
    let balance = d.balance;
    if (T.paid > 0 && balance === 'Total') balance = 'Balance';
    const dueValue = isInvoiceType(i.docType) && i.terms === '0' ? 'On receipt' : fmtDate(i.dueDate);
    return Object.assign({}, d, { balance, dueValue });
  }

  /* ---------- Storage ---------- */
  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && typeof s.invoices === 'object') { s.assets = s.assets || {}; return s; }
      }
    } catch (e) { /* corrupted or blocked storage: start fresh */ }
    return { v: 1, invoices: {}, assets: {}, currentId: null };
  }
  const store = loadStore();
  let inv = null;
  let saveTimer = 0;
  let saveErrorShown = false;

  function hashStr(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'img' + (h >>> 0).toString(36) + s.length.toString(36);
  }

  function persist() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    inv.updatedAt = Date.now();
    store.invoices[inv.id] = inv;
    store.currentId = inv.id;
    // Drop untouched drafts other than the open one, and images nothing uses.
    Object.keys(store.invoices).forEach((id) => { if (id !== inv.id && !store.invoices[id].touched) delete store.invoices[id]; });
    const used = new Set();
    Object.values(store.invoices).forEach((i) => {
      if (i.business && i.business.logo) used.add(i.business.logo.key);
      if (i.signature) used.add(i.signature.key);
    });
    Object.keys(store.assets).forEach((k) => { if (!used.has(k)) delete store.assets[k]; });
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
      setSaveState('saved');
      saveErrorShown = false;
    } catch (e) {
      setSaveState('error');
      if (!saveErrorShown) {
        saveErrorShown = true;
        toast("Couldn't save: this browser's storage is full. Delete old invoices or use a smaller logo.", 'error');
      }
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    setSaveState('saving');
    saveTimer = setTimeout(persist, 400);
  }
  function flushSave() { if (saveTimer) persist(); }
  function touch() { inv.touched = true; scheduleSave(); }

  function setSaveState(state) {
    const el = $('#save-state');
    el.dataset.state = state;
    if (state === 'saved') { el.innerHTML = `${ICON.check}Saved`; el.title = 'Saved in this browser'; }
    else if (state === 'saving') { el.textContent = 'Saving…'; el.title = ''; }
    else if (state === 'error') { el.textContent = 'Not saved'; el.title = "This browser's storage is full"; }
  }

  function nextNumber() {
    let best = null, bestN = -1;
    Object.values(store.invoices).forEach((i) => {
      const m = /^(.*?)(\d+)(\D*)$/.exec((i.number || '').trim());
      if (m && +m[2] > bestN) { bestN = +m[2]; best = m; }
    });
    if (!best) return 'INV-0001';
    return best[1] + String(bestN + 1).padStart(best[2].length, '0') + best[3];
  }

  function newFrom(base) {
    const n = blankInvoice();
    if (base) {
      n.business = clone(base.business);
      n.currency = base.currency;
      n.design = clone(base.design);
      n.terms = base.terms === 'custom' ? '14' : base.terms;
      n.docType = base.docType;
      n.taxes = base.taxes.map((t) => ({ id: uid(), label: t.label, rate: t.rate }));
      n.payment = base.payment;
      n.notes = base.notes;
      n.signature = base.signature ? clone(base.signature) : null;
      n.signName = base.signName;
      n.dueDate = addDays(n.issueDate, num(n.terms));
    }
    n.number = nextNumber();
    return n;
  }

  /* ---------- Images (logo and signature) ---------- */
  const blobCache = new Map();
  function dataUrlToBlob(data) {
    const comma = data.indexOf(',');
    const head = data.slice(0, comma), body = data.slice(comma + 1);
    const mime = (/data:([^;,]+)/.exec(head) || [])[1] || 'application/octet-stream';
    const bin = /;base64/.test(head) ? atob(body) : decodeURIComponent(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  function imgUrl(key) {
    if (!key || !store.assets[key]) return '';
    if (!blobCache.has(key)) {
      let url = store.assets[key];
      try { url = URL.createObjectURL(dataUrlToBlob(url)); } catch (e) { /* fall back to the data URL */ }
      blobCache.set(key, url);
    }
    return blobCache.get(key);
  }

  const loadImg = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

  async function readImage(file, maxSide) {
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) throw new Error('type');
    if (file.size > 8 * 1024 * 1024) throw new Error('size');
    const dataUrl = await readFile(file);
    const im = await loadImg(dataUrl);
    const w = im.naturalWidth || 300, h = im.naturalHeight || 100;
    if (file.type === 'image/svg+xml') return { data: dataUrl, w, h };
    const s = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    c.getContext('2d').drawImage(im, 0, 0, cw, ch);
    let out;
    if (file.type === 'image/jpeg') out = c.toDataURL('image/jpeg', 0.92);
    else {
      out = c.toDataURL('image/png');
      if (out.length > 350000) {
        const webp = c.toDataURL('image/webp', 0.9);
        if (webp.startsWith('data:image/webp') && webp.length < out.length) out = webp;
      }
    }
    return { data: out, w: cw, h: ch };
  }

  async function setImage(target, file) {
    try {
      const res = await readImage(file, 640);
      const key = hashStr(res.data);
      store.assets[key] = res.data;
      const ref = { key, w: res.w, h: res.h };
      if (target === 'logo') inv.business.logo = ref; else inv.signature = ref;
      touch();
      updateImageFields();
      queueRender();
      toast(target === 'logo' ? 'Logo added' : 'Signature added');
    } catch (err) {
      const msg = err && err.message === 'type'
        ? "That file type isn't supported. Use a PNG, JPG, SVG or WebP image."
        : err && err.message === 'size'
          ? 'That image is over 8 MB. Choose a smaller file.'
          : "Couldn't read that image. Try a different file.";
      toast(msg, 'error');
    }
  }

  /* ---------- Elements ---------- */
  const editorEl = $('#editor');
  const previewEl = $('#preview');
  const stackEl = $('#sheet-stack');
  const deskEl = $('#desk');
  const itemsEl = $('#items-list');
  const taxesEl = $('#tax-list');
  const thumbsEl = $('#thumbs');
  const drawer = $('#drawer');
  let activeTab = 'details';

  /* ---------- Rendering ---------- */
  function makeCtx(i, T, opt) {
    const cur = i.currency;
    return {
      inv: i, totals: T, labels: labelsFor(i, T),
      preview: !!opt.preview, edit: !!opt.edit,
      paper: PAPERS[i.design.paper] || PAPERS.a4,
      money: (n) => money(n, cur), qty: (n) => qtyFmt.format(n), pct: (n) => pctFmt.format(num(n)),
      date: fmtDate, img: imgUrl,
    };
  }

  let renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; renderNow(); });
  }
  function renderNow() {
    const T = compute(inv);
    previewEl.innerHTML = Tpl.render(makeCtx(inv, T, { preview: true, edit: true }));
    fitPreview();
    updateEditorTotals(T);
    $('#sample-line').hidden = !isEmpty(inv);
    if (activeTab === 'design') queueThumbs();
  }

  function fitPreview() {
    const art = previewEl.firstElementChild;
    if (!art || !deskEl.clientWidth) return;
    const paper = PAPERS[inv.design.paper] || PAPERS.a4;
    const cs = getComputedStyle(deskEl);
    const avail = deskEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 16;
    if (avail <= 0) return;
    const s = Math.min(1, avail / paper.w);
    previewEl.style.transform = `scale(${s})`;
    stackEl.style.width = `${paper.w * s}px`;
    stackEl.style.height = `${art.offsetHeight * s}px`;
  }

  let thumbTimer = 0;
  function queueThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(renderThumbs, 200); }
  function renderThumbs() {
    if (activeTab !== 'design' || !thumbsEl.offsetParent) return;
    const T = compute(inv);
    const paper = PAPERS[inv.design.paper] || PAPERS.a4;
    $$('.thumb', thumbsEl).forEach((btn) => {
      const box = $('.thumb-page', btn);
      const w = box.clientWidth || 180;
      const s = w / paper.w;
      box.style.height = `${Math.round(paper.h * s)}px`;
      const copy = Object.assign({}, inv, { design: Object.assign({}, inv.design, { template: btn.dataset.template }) });
      box.innerHTML = Tpl.render(makeCtx(copy, T, { preview: true, edit: false }));
      box.firstElementChild.style.transform = `scale(${s})`;
      btn.setAttribute('aria-pressed', String(btn.dataset.template === inv.design.template));
    });
  }

  function isEmpty(i) {
    return !has(i.business.name) && !has(i.client.name) && !i.business.logo &&
      i.items.every((it) => !has(it.description) && !num(it.rate));
  }

  /* ---------- Editor: static options ---------- */
  function buildStatic() {
    $('#currency').innerHTML = CURRENCIES.map(([c, n]) => `<option value="${c}">${c}, ${esc(n)}</option>`).join('');

    $('#swatches').innerHTML = SWATCHES.map(([c, n]) =>
      `<label class="swatch" title="${n}"><input type="radio" name="accent" value="${c}" data-bind="design.accent"><span class="swatch-dot" style="--c:${c}"></span><span class="sr-only">${n}</span></label>`
    ).join('') +
      `<label class="swatch-custom" id="swatch-custom" title="Pick any color"><input type="color" data-bind="design.accent" aria-label="Custom accent color"><span>Custom</span></label>`;

    thumbsEl.innerHTML = Tpl.LIST.map((t) =>
      `<button type="button" class="thumb" data-action="template" data-template="${t.id}" aria-pressed="false"><span class="thumb-page"></span><span class="thumb-name">${t.name}</span><span class="thumb-note">${t.note}</span></button>`
    ).join('');

    $('#logo-thumb').innerHTML = ICON.upload;
    $('#sign-thumb').innerHTML = ICON.upload;
  }

  /* ---------- Editor: fill from the invoice ---------- */
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  function setPath(obj, path, val) {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((o, k) => (o[k] = o[k] || {}), obj);
    target[last] = val;
  }
  function setField(path, value) {
    $$(`[data-bind="${path}"]`, editorEl).forEach((el) => {
      if (el.type === 'radio') el.checked = String(value) === el.value;
      else el.value = value == null ? '' : value;
    });
  }

  function fillForm() {
    if (!CURRENCIES.some(([c]) => c === inv.currency)) {
      $('#currency').insertAdjacentHTML('beforeend', `<option value="${esc(inv.currency)}">${esc(inv.currency)}</option>`);
    }
    $$('[data-bind]', editorEl).forEach((el) => {
      const v = getPath(inv, el.dataset.bind);
      if (el.type === 'radio') el.checked = String(v).toLowerCase() === el.value.toLowerCase();
      else if (el.type === 'color') el.value = /^#[0-9a-f]{6}$/i.test(v) ? v : '#34309a';
      else el.value = v == null ? '' : v;
    });
    renderItemsEditor();
    renderTaxesEditor();
    updateImageFields();
    updateDocTypeUI();
    syncAccentUI();
    autogrowAll();
  }

  function autogrow(el) {
    if (!el.offsetParent) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }
  const autogrowAll = () => $$('textarea.autogrow', editorEl).forEach(autogrow);

  function updateDocTypeUI() {
    const d = DOC_TYPES[inv.docType] || DOC_TYPES.invoice;
    const invoiceLike = isInvoiceType(inv.docType);
    $('#number-label').textContent = d.number;
    $('#due-label').textContent = d.due;
    $('#h-client').textContent = d.billTo;
    $('#h-details').textContent = `${d.title} details`;
    $('#terms-field').hidden = inv.docType === 'receipt';
    $('#terms-label').textContent = invoiceLike ? 'Payment terms' : 'Valid for';
    $('#terms option[value="0"]').textContent = invoiceLike ? 'Due on receipt' : 'Same day';
    $('#client-tax-label').textContent = `Client ${inv.business.taxLabel || 'tax ID'}`;
    $('#discount-type option[value="fixed"]').textContent = inv.currency;
  }

  function syncAccentUI() {
    const a = String(inv.design.accent).toLowerCase();
    let matched = false;
    $$('input[name="accent"]').forEach((r) => { r.checked = r.value === a; if (r.checked) matched = true; });
    $('#swatch-custom').classList.toggle('is-active', !matched);
    const picker = $('#swatch-custom input');
    if (/^#[0-9a-f]{6}$/i.test(a)) picker.value = a;
  }

  function updateImageFields() {
    const logo = inv.business.logo && imgUrl(inv.business.logo.key);
    $('#logo-thumb').innerHTML = logo ? `<img src="${esc(logo)}" alt="Current logo">` : ICON.upload;
    $('#logo-title').textContent = logo ? 'Replace logo' : 'Add your logo';
    $('#remove-logo').hidden = !logo;
    const sign = inv.signature && imgUrl(inv.signature.key);
    $('#sign-thumb').innerHTML = sign ? `<img src="${esc(sign)}" alt="Current signature">` : ICON.upload;
    $('#sign-title').textContent = sign ? 'Replace signature' : 'Add a signature image';
    $('#remove-signature').hidden = !sign;
  }

  /* ---------- Items ---------- */
  function renderItemsEditor() {
    const n = inv.items.length;
    itemsEl.innerHTML = inv.items.map((it, i) => `
      <li class="item" data-id="${esc(it.id)}">
        <span class="item-no" aria-hidden="true">${i + 1}</span>
        <div class="item-main">
          <label class="sr-only" for="desc-${esc(it.id)}">Item ${i + 1} description</label>
          <textarea class="input autogrow" id="desc-${esc(it.id)}" rows="1" data-item-field="description" placeholder="Item or service">${esc(it.description)}</textarea>
          <div class="item-tools">
            <button type="button" class="icon-btn" data-action="item-up" aria-label="Move item ${i + 1} up"${i === 0 ? ' disabled' : ''}>${ICON.up}</button>
            <button type="button" class="icon-btn" data-action="item-down" aria-label="Move item ${i + 1} down"${i === n - 1 ? ' disabled' : ''}>${ICON.down}</button>
            <button type="button" class="icon-btn danger" data-action="item-remove" aria-label="Remove item ${i + 1}">${ICON.x}</button>
          </div>
        </div>
        <div class="item-nums">
          <label class="mini"><span>Qty</span><input class="input num" type="number" min="0" step="any" inputmode="decimal" data-item-field="qty" value="${esc(it.qty)}"></label>
          <label class="mini"><span>Rate</span><input class="input num" type="number" step="any" inputmode="decimal" data-item-field="rate" value="${esc(it.rate)}" placeholder="0.00"></label>
          <div class="mini item-amount"><span>Amount</span><output data-amount></output></div>
        </div>
      </li>`).join('');
    $$('textarea.autogrow', itemsEl).forEach(autogrow);
  }

  function addItem() {
    const it = blankItem();
    inv.items.push(it);
    touch();
    renderItemsEditor();
    queueRender();
    const ta = $(`#desc-${CSS.escape(it.id)}`);
    if (ta) { ta.focus(); ta.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }
  }

  function itemAction(action, btn) {
    const li = btn.closest('[data-id]');
    const idx = inv.items.findIndex((it) => it.id === li.dataset.id);
    if (idx < 0) return;
    let focusSel = null;
    if (action === 'item-remove') {
      if (inv.items.length === 1) { inv.items[0] = blankItem(); }
      else inv.items.splice(idx, 1);
      const next = inv.items[Math.min(idx, inv.items.length - 1)];
      focusSel = `#desc-${CSS.escape(next.id)}`;
    } else {
      const to = action === 'item-up' ? idx - 1 : idx + 1;
      if (to < 0 || to >= inv.items.length) return;
      const [moved] = inv.items.splice(idx, 1);
      inv.items.splice(to, 0, moved);
      focusSel = `.item[data-id="${CSS.escape(moved.id)}"] [data-action="${action}"]`;
    }
    touch();
    renderItemsEditor();
    queueRender();
    const f = focusSel && $(focusSel, itemsEl);
    if (f && !f.disabled) f.focus();
    else if (f) { const desc = f.closest('.item').querySelector('textarea'); if (desc) desc.focus(); }
  }

  /* ---------- Taxes ---------- */
  function renderTaxesEditor() {
    taxesEl.innerHTML = inv.taxes.map((t, i) => `
      <li class="tax-row" data-id="${esc(t.id)}">
        <input class="input" data-tax-field="label" value="${esc(t.label)}" placeholder="Tax name" aria-label="Tax ${i + 1} name">
        <div class="suffix"><input class="input num" type="number" min="0" step="any" inputmode="decimal" data-tax-field="rate" value="${esc(t.rate)}" placeholder="0" aria-label="Tax ${i + 1} rate in percent"><span>%</span></div>
        <output class="tax-amt" data-tax-amount></output>
        <button type="button" class="icon-btn danger" data-action="tax-remove" aria-label="Remove tax ${i + 1}">${ICON.x}</button>
      </li>`).join('');
  }
  function addTax() {
    const t = { id: uid(), label: inv.taxes.length ? '' : TAX_NAME, rate: '' };
    inv.taxes.push(t);
    touch();
    renderTaxesEditor();
    queueRender();
    const row = $(`.tax-row[data-id="${CSS.escape(t.id)}"]`, taxesEl);
    if (row) $(inv.taxes.length === 1 ? '[data-tax-field="rate"]' : '[data-tax-field="label"]', row).focus();
  }

  function updateEditorTotals(T) {
    const m = (n) => money(n, inv.currency);
    T.items.forEach((it) => {
      const o = $(`.item[data-id="${CSS.escape(it.id)}"] [data-amount]`, itemsEl);
      if (o) o.textContent = m(it.amount);
    });
    $$('[data-tax-amount]', taxesEl).forEach((o, i) => { o.textContent = T.taxes[i] ? m(T.taxes[i].amount) : ''; });
    $('#sum-subtotal').textContent = m(T.subtotal);
    $('#sum-total-row').hidden = !(T.paid > 0);
    $('#sum-total').textContent = m(T.total);
    $('#sum-due-label').textContent = labelsFor(inv, T).balance;
    $('#sum-due').textContent = m(T.due);
  }

  /* ---------- Editor events ---------- */
  function onEditorInput(e) {
    const t = e.target;
    if (t.matches('textarea.autogrow')) autogrow(t);

    if (t.dataset.bind) {
      if (t.type === 'radio' && !t.checked) return;
      const path = t.dataset.bind;
      let v = t.value;
      if (path === 'design.accent') v = v.toLowerCase();
      setPath(inv, path, v);

      if (path === 'issueDate' || path === 'terms') {
        if (inv.terms !== 'custom') { inv.dueDate = addDays(inv.issueDate, num(inv.terms)); setField('dueDate', inv.dueDate); }
      } else if (path === 'dueDate') {
        const match = TERMS.find((d) => addDays(inv.issueDate, d) === inv.dueDate);
        inv.terms = match != null ? String(match) : 'custom';
        setField('terms', inv.terms);
      } else if (path === 'docType') {
        if (inv.docType === 'receipt') { inv.terms = '0'; inv.dueDate = inv.issueDate; setField('terms', '0'); setField('dueDate', inv.dueDate); }
        updateDocTypeUI();
      } else if (path === 'currency' || path === 'business.taxLabel') {
        updateDocTypeUI();
      } else if (path === 'design.accent') {
        syncAccentUI();
      } else if (path === 'design.template') {
        renderThumbs();
      }
      touch();
      queueRender();
      return;
    }

    if (t.dataset.itemField) {
      const it = inv.items.find((x) => x.id === t.closest('[data-id]').dataset.id);
      if (it) { it[t.dataset.itemField] = t.value; touch(); queueRender(); }
      return;
    }

    if (t.dataset.taxField) {
      const tax = inv.taxes.find((x) => x.id === t.closest('[data-id]').dataset.id);
      if (tax) { tax[t.dataset.taxField] = t.value; touch(); queueRender(); }
    }
  }

  function onEditorChange(e) {
    const t = e.target;
    if (t.dataset.file && t.files && t.files[0]) {
      setImage(t.dataset.file, t.files[0]);
      t.value = '';
    }
  }

  /* ---------- Tabs and views ---------- */
  function setTab(name, focus) {
    activeTab = name;
    $$('[role="tab"]').forEach((tab) => {
      const on = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    });
    $('#panel-details').hidden = name !== 'details';
    $('#panel-design').hidden = name !== 'design';
    if (name === 'design') renderThumbs(); else autogrowAll();
  }

  function setView(view) {
    document.body.dataset.view = view;
    $$('.mobile-switch button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'preview') { fitPreview(); window.scrollTo(0, 0); }
    else { autogrowAll(); if (activeTab === 'design') renderThumbs(); }
  }

  /* Clicking a part of the preview jumps to the matching field. */
  function focusField(key) {
    let el = null;
    if (key === 'logo') el = $('#logo-input');
    else if (key === 'items') el = $('textarea', itemsEl);
    else if (key === 'totals') el = $('#discount-value');
    else if (key.startsWith('item:')) el = $(`#desc-${CSS.escape(key.slice(5))}`);
    else el = $(`[data-bind="${CSS.escape(key)}"]`, $('#panel-details'));
    if (!el) return;
    if (isNarrow()) setView('edit');
    if (activeTab !== 'details') setTab('details');
    const target = el.closest('.field, .drop, .item, .sum-row') || el;
    target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  }

  /* ---------- Invoices list ---------- */
  function listStatus(i, T) {
    if (['quote', 'estimate', 'proforma'].includes(i.docType)) return ['quote', DOC_TYPES[i.docType].title];
    if (i.docType === 'receipt') return ['paid', 'Receipt'];
    if (i.status === 'draft') return ['draft', 'Draft'];
    if (i.status === 'paid' || (T.total > 0 && T.due <= 0)) return ['paid', 'Paid'];
    const due = parseISO(i.dueDate);
    const today = parseISO(todayISO());
    if (i.status === 'overdue' || (due && due < today && T.due > 0)) return ['overdue', 'Overdue'];
    return ['open', 'Unpaid'];
  }

  function renderList() {
    const q = $('#list-search').value.trim().toLowerCase();
    const all = Object.values(store.invoices)
      .filter((i) => i.touched || i.id === inv.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const rows = all.filter((i) => !q || `${i.number} ${i.client && i.client.name}`.toLowerCase().includes(q));
    const listEl = $('#inv-list');
    if (!rows.length) {
      listEl.innerHTML = `<li class="inv-empty">${all.length ? 'No invoices match that search.' : 'Invoices you create will show up here.'}</li>`;
      return;
    }
    listEl.innerHTML = rows.map((raw) => {
      const i = normalize(raw);
      const T = compute(i);
      const [cls, label] = listStatus(i, T);
      const current = i.id === inv.id;
      return `<li class="inv-row${current ? ' is-current' : ''}">
        <button type="button" class="inv-open" data-action="open" data-id="${esc(i.id)}"${current ? ' aria-current="true"' : ''}>
          <span class="inv-num">${esc(i.number || 'No number')}</span>
          <span class="inv-amt">${esc(money(T.total, i.currency))}</span>
          <span class="inv-client">${esc(has(i.client.name) ? i.client.name : 'No client yet')}</span>
          <span class="inv-date">${esc(fmtDate(i.issueDate))}</span>
        </button>
        <div class="inv-row-foot">
          <span class="status status-${cls}">${esc(label)}</span>
          <button type="button" class="mini-btn" data-action="duplicate" data-id="${esc(i.id)}">Duplicate</button>
          <button type="button" class="mini-btn danger" data-action="delete" data-id="${esc(i.id)}">Delete</button>
        </div>
      </li>`;
    }).join('');
  }

  function openDrawer() {
    flushSave();
    $('#list-search').value = '';
    renderList();
    drawer.showModal();
  }

  function switchTo(next, message) {
    flushSave();
    if (inv && !inv.touched && inv.id !== next.id) delete store.invoices[inv.id];
    inv = normalize(next);
    persist();
    fillForm();
    renderNow();
    editorEl.scrollTop = 0;
    if (message) toast(message);
  }

  function openInvoice(id) {
    const target = store.invoices[id];
    if (!target) return;
    drawer.close();
    if (id === inv.id) return;
    switchTo(target, `Opened ${target.number || 'invoice'}`);
  }

  function duplicateInvoice(id) {
    const src = store.invoices[id];
    if (!src) return;
    flushSave();
    const copy = normalize(clone(src));
    copy.id = uid();
    copy.number = nextNumber();
    copy.issueDate = todayISO();
    copy.terms = copy.terms === 'custom' ? '14' : copy.terms;
    copy.dueDate = copy.docType === 'receipt' ? copy.issueDate : addDays(copy.issueDate, num(copy.terms));
    copy.status = 'none';
    copy.paid = '';
    copy.touched = true;
    copy.createdAt = copy.updatedAt = Date.now();
    store.invoices[copy.id] = copy;
    drawer.close();
    switchTo(copy, `Duplicated as ${copy.number}`);
  }

  const pendingDelete = new Map();
  function deleteInvoice(id, btn) {
    if (!pendingDelete.has(id)) {
      btn.textContent = 'Confirm delete';
      btn.classList.add('is-confirming');
      pendingDelete.set(id, setTimeout(() => {
        pendingDelete.delete(id);
        if (btn.isConnected) { btn.textContent = 'Delete'; btn.classList.remove('is-confirming'); }
      }, 4000));
      return;
    }
    clearTimeout(pendingDelete.get(id));
    pendingDelete.delete(id);
    const removed = store.invoices[id];
    delete store.invoices[id];
    if (id === inv.id) {
      const rest = Object.values(store.invoices).filter((i) => i.touched).sort((a, b) => b.updatedAt - a.updatedAt);
      inv = rest.length ? normalize(rest[0]) : newFrom(removed);
      fillForm();
      renderNow();
    }
    persist();
    renderList();
    toast(`Deleted ${(removed && removed.number) || 'invoice'}`);
  }

  function newInvoice() {
    flushSave();
    const base = inv;
    if (!base.touched) delete store.invoices[base.id];
    const n = newFrom(base);
    inv = n;
    persist();
    fillForm();
    renderNow();
    setTab('details');
    if (isNarrow()) setView('edit');
    editorEl.scrollTop = 0;
    window.scrollTo(0, 0);
    toast(`Started ${n.number}. Your business details carried over.`);
  }

  /* ---------- Sample data ---------- */
  const SAMPLE_SCALE = { INR: 80, PKR: 250, BDT: 110, LKR: 300, NPR: 130, JPY: 150, KRW: 1300, IDR: 15000, NGN: 1500, KES: 130, PHP: 55, THB: 35, ZAR: 18, MXN: 17, EGP: 48, TRY: 34, CNY: 7, HKD: 8, SEK: 10, NOK: 10, DKK: 7, BRL: 5, GHS: 13, PLN: 4, AED: 4, SAR: 4, MYR: 4 };
  function loadSample() {
    const s = SAMPLE_SCALE[inv.currency] || 1;
    const r = (n) => String(Math.round(n * s));
    Object.assign(inv.business, {
      name: 'Fernleaf Studio', email: 'hello@example.com', phone: '+1 555 0142',
      address: '18 Harbour Street\nSpringfield 40210', website: 'www.example.com',
    });
    Object.assign(inv.client, { name: 'Brightside Bakery', email: 'accounts@example.com', phone: '', address: '7 Mill Lane\nRiverside 40388' });
    inv.items = [
      { id: uid(), description: 'Brand identity design\nLogo, color palette and type system', qty: '1', rate: r(1200) },
      { id: uid(), description: 'Website design\nHome, menu, about and contact pages', qty: '4', rate: r(350) },
      { id: uid(), description: 'Social media templates', qty: '10', rate: r(25) },
    ];
    if (!inv.taxes.length) inv.taxes = [{ id: uid(), label: TAX_NAME, rate: '10' }];
    inv.payment = 'Bank transfer\nAccount name: Fernleaf Studio\nAccount no.: 0000 1234 5678';
    inv.notes = 'Thank you for your business. Please include the invoice number with your payment.';
    inv.signName = 'Alex Morgan';
    touch();
    fillForm();
    renderNow();
    toast('Sample details added. Replace them with your own.');
  }

  /* ---------- PDF export ---------- */
  async function waitAssets(root) {
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* ignore */ } }
    await Promise.all($$('img', root).map((im) => (im.complete && im.naturalWidth
      ? (im.decode ? im.decode().catch(() => {}) : null)
      : new Promise((res) => { im.onload = im.onerror = res; }))));
  }

  /* Split a tall invoice into pages, cutting only between rows or blocks. */
  function pageSlices(el, paper) {
    const total = el.offsetHeight;
    if (total <= paper.h + 1) return [{ from: 0, to: total, offset: 0 }];
    const top = el.getBoundingClientRect().top;
    const bounds = $$('.brk', el).map((n) => n.getBoundingClientRect().bottom - top).filter((b) => b > 0).sort((a, b) => a - b);
    const TOP = 48, BOTTOM = 56;
    const out = [];
    let from = 0, first = true;
    for (let guard = 0; guard < 50; guard++) {
      const offset = first ? 0 : TOP;
      if (total - from <= paper.h - offset) { out.push({ from, to: total, offset }); break; }
      const limit = from + paper.h - offset - BOTTOM;
      let cut = 0;
      bounds.forEach((b) => { if (b > from + 80 && b <= limit) cut = b; });
      if (!cut) cut = limit;
      out.push({ from, to: cut, offset });
      from = cut;
      first = false;
    }
    return out;
  }

  function fileName() {
    const d = DOC_TYPES[inv.docType] || DOC_TYPES.invoice;
    const base = [d.title, inv.number, inv.client.name].filter(has).join(' ');
    return (base.replace(/[\\/:*?"<>|#%]+/g, '').replace(/\s+/g, '-').slice(0, 90) || 'invoice') + '.pdf';
  }

  let exporting = false;
  async function downloadPdf(btn) {
    if (exporting) return;
    if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) {
      toast('The PDF tool didn\'t load. Check your internet connection, or use Print and choose "Save as PDF".', 'error');
      return;
    }
    exporting = true;
    const label = $('.btn-text', btn);
    const oldLabel = label.innerHTML;
    btn.setAttribute('aria-busy', 'true');
    label.textContent = window.innerWidth < 640 ? 'Creating…' : 'Creating PDF…';
    const host = document.createElement('div');
    host.className = 'export-host';
    host.setAttribute('aria-hidden', 'true');
    try {
      flushSave();
      const paper = PAPERS[inv.design.paper] || PAPERS.a4;
      host.innerHTML = Tpl.render(makeCtx(inv, compute(inv), { preview: false, edit: false }));
      document.body.appendChild(host);
      const el = host.firstElementChild;
      await waitAssets(el);

      // Keep the canvas under ~16 megapixels so mobile Safari can draw it.
      const height = el.offsetHeight;
      const scale = Math.max(1.2, Math.min(2.5, Math.sqrt(16e6 / (paper.w * height))));
      const canvas = await window.html2canvas(el, { scale, backgroundColor: '#ffffff', useCORS: true, logging: false });
      const slices = pageSlices(el, paper);

      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: paper === PAPERS.letter ? 'letter' : 'a4', orientation: 'portrait', compress: true });
      const ratio = canvas.width / paper.w;
      slices.forEach((s, idx) => {
        if (idx) pdf.addPage();
        const page = document.createElement('canvas');
        page.width = Math.round(paper.w * ratio);
        page.height = Math.round(paper.h * ratio);
        const g = page.getContext('2d');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, page.width, page.height);
        const sy = Math.round(s.from * ratio);
        const sh = Math.min(canvas.height - sy, Math.round((s.to - s.from) * ratio));
        if (sh > 0) g.drawImage(canvas, 0, sy, canvas.width, sh, 0, Math.round(s.offset * ratio), page.width, sh);
        if (slices.length > 1) {
          g.fillStyle = '#8a8f9d';
          g.font = `${Math.round(10 * ratio)}px "Hanken Grotesk", system-ui, sans-serif`;
          g.textAlign = 'right';
          g.fillText(`Page ${idx + 1} of ${slices.length}`, page.width - 48 * ratio, page.height - 24 * ratio);
        }
        pdf.addImage(page.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, paper.mmW, paper.mmH, undefined, 'FAST');
      });

      const d = DOC_TYPES[inv.docType] || DOC_TYPES.invoice;
      pdf.setProperties({ title: `${d.title} ${inv.number}`.trim(), author: inv.business.name || '', creator: APP_NAME });
      pdf.save(fileName());
      toast(slices.length > 1 ? `PDF downloaded (${slices.length} pages)` : 'PDF downloaded');
    } catch (err) {
      console.error(err);
      toast('Couldn\'t create the PDF. Try again, or use Print and choose "Save as PDF".', 'error');
    } finally {
      host.remove();
      btn.removeAttribute('aria-busy');
      label.innerHTML = oldLabel;
      exporting = false;
    }
  }

  /* ---------- Print ---------- */
  async function printInvoice() {
    const root = $('#print-root');
    const paper = PAPERS[inv.design.paper] || PAPERS.a4;
    root.innerHTML = Tpl.render(makeCtx(inv, compute(inv), { preview: false, edit: false }));
    $('#page-style').textContent = `@page { size: ${paper.css} portrait; margin: 12mm 0; } @page :first { margin-top: 0; }`;
    await waitAssets(root);
    window.print();
  }
  window.addEventListener('afterprint', () => { $('#print-root').innerHTML = ''; });

  /* ---------- Toast ---------- */
  let toastTimer = 0;
  function toast(message, tone) {
    const el = $('#toast');
    el.textContent = message;
    el.dataset.tone = tone || '';
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), tone === 'error' ? 6000 : 3000);
  }

  /* ---------- Wire up ---------- */
  function bind() {
    editorEl.addEventListener('input', onEditorInput);
    editorEl.addEventListener('change', onEditorChange);

    // Drag and drop images onto the logo and signature zones.
    $$('[data-drop]').forEach((zone) => {
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('is-over');
        const f = e.dataTransfer && e.dataTransfer.files[0];
        if (f) setImage(zone.dataset.drop, f);
      });
    });
    // A file dropped anywhere else should not navigate away from the page.
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      const a = el.dataset.action;
      switch (a) {
        case 'open-list': openDrawer(); break;
        case 'close-list': drawer.close(); break;
        case 'new': newInvoice(); break;
        case 'print': printInvoice(); break;
        case 'download': downloadPdf(el); break;
        case 'sample': loadSample(); break;
        case 'add-item': addItem(); break;
        case 'add-tax': addTax(); break;
        case 'item-up': case 'item-down': case 'item-remove': itemAction(a, el); break;
        case 'tax-remove': {
          const id = el.closest('[data-id]').dataset.id;
          inv.taxes = inv.taxes.filter((t) => t.id !== id);
          touch(); renderTaxesEditor(); queueRender();
          break;
        }
        case 'remove-logo': inv.business.logo = null; touch(); updateImageFields(); queueRender(); break;
        case 'remove-signature': inv.signature = null; touch(); updateImageFields(); queueRender(); break;
        case 'template':
          inv.design.template = el.dataset.template;
          $$('.thumb', thumbsEl).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
          touch(); queueRender();
          break;
        case 'open': openInvoice(el.dataset.id); break;
        case 'duplicate': duplicateInvoice(el.dataset.id); break;
        case 'delete': deleteInvoice(el.dataset.id, el); break;
        default: break;
      }
    });

    // Tabs, with arrow-key support.
    const tabs = $$('[role="tab"]');
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => setTab(tab.dataset.tab));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        setTab(next.dataset.tab, true);
      });
    });

    $$('.mobile-switch button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    previewEl.addEventListener('click', (e) => {
      const t = e.target.closest('[data-edit]');
      if (t) focusField(t.dataset.edit);
    });

    drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });
    $('#list-search').addEventListener('input', renderList);

    if ('ResizeObserver' in window) new ResizeObserver(() => fitPreview()).observe(deskEl);
    else window.addEventListener('resize', fitPreview);
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => { fitPreview(); autogrowAll(); });

    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
  }

  function init() {
    buildStatic();
    const saved = store.currentId && store.invoices[store.currentId];
    if (saved) inv = normalize(saved);
    else {
      const recent = Object.values(store.invoices).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      inv = recent ? normalize(recent) : blankInvoice();
    }
    bind();
    fillForm();
    renderNow();
    persist();
  }

  init();
})();
