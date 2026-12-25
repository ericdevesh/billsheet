/* Billsheet: invoice editor, local storage and PDF export.
   Everything runs in the browser; nothing is sent to a server. */
(function () {
  'use strict';

  const APP_NAME = 'Billsheet';
  const STORE_KEY = 'billsheet:v1';
  const DAMAGED_KEY = 'billsheet:damaged';
  const BACKUP_KEY = 'billsheet:last-backup';
  const Tpl = window.InvoiceTemplates;
  const Core = window.BillsheetCore;
  const Rules = window.BillsheetRules;
  const Pdf = window.InvoicePdf;
  const { num, has, isNumber, round, digits, compute } = Core;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = Tpl.esc;
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isNarrow = () => window.matchMedia('(max-width: 900px)').matches;

  /* ---------- Locale-aware defaults ---------- */
  const LOCALE = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';

  const TZ_REGION = {
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'Europe/Dublin': 'IE',
    'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
    'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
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
    ['QAR', 'Qatari riyal'], ['KWD', 'Kuwaiti dinar'], ['BHD', 'Bahraini dinar'], ['OMR', 'Omani rial'],
  ];
  const REGION_CURRENCY = {
    US: 'USD', GB: 'GBP', IN: 'INR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', AE: 'AED', SA: 'SAR',
    ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', EG: 'EGP', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
    MY: 'MYR', PH: 'PHP', ID: 'IDR', TH: 'THB', JP: 'JPY', CN: 'CNY', HK: 'HKD', KR: 'KRW', CH: 'CHF',
    SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', TR: 'TRY', BR: 'BRL', MX: 'MXN', EU: 'EUR', IE: 'EUR',
    QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR',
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
  function money(n, cur, maxDigits = digits(cur)) {
    const key = cur + maxDigits;
    if (!moneyFormatters[key]) {
      const loc = cur === 'INR' ? 'en-IN' : LOCALE;
      try { moneyFormatters[key] = new Intl.NumberFormat(loc, { style: 'currency', currency: cur, maximumFractionDigits: maxDigits }); }
      catch (e) { moneyFormatters[key] = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: maxDigits }); }
    }
    return moneyFormatters[key].format(round(n, maxDigits) + 0);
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
  const blankItem = () => ({ id: uid(), description: '', code: '', qty: '1', rate: '' });

  function blankInvoice() {
    const today = todayISO();
    return {
      id: uid(), touched: false, createdAt: Date.now(), updatedAt: Date.now(),
      docType: 'invoice', number: 'INV-0001', autoNumber: 'INV-0001', issueDate: today, terms: '14', dueDate: addDays(today, 14), reference: '',
      currency: DEFAULT_CURRENCY,
      business: { name: '', email: '', phone: '', address: '', website: '', taxLabel: TAX_ID_LABEL, taxId: '', logo: null },
      client: { name: '', email: '', phone: '', address: '', taxId: '', placeOfSupply: '' },
      items: [blankItem()],
      showCodes: false,
      discount: { type: 'percent', value: '' },
      taxes: [], shipping: '', paid: '',
      showWords: DEFAULT_CURRENCY === 'INR',
      payment: '', notes: '', signature: null, signName: '',
      status: 'none',
      design: { template: 'classic', accent: '#34309a', font: 'default', paper: DEFAULT_PAPER, logoSize: 64 },
    };
  }

  /* Saved data can come from an older version or a backup file, so take only
     known fields and make sure each one has a usable type. */
  const TEXT_FIELDS = ['number', 'issueDate', 'terms', 'dueDate', 'reference', 'currency', 'shipping', 'paid', 'payment', 'notes', 'signName', 'status', 'docType'];
  const STATUSES = ['none', 'paid', 'unpaid', 'overdue', 'draft'];
  const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
  function strings(defaults, raw) {
    const out = Object.assign({}, defaults);
    Object.keys(defaults).forEach((k) => { if (isObj(raw) && raw[k] != null && typeof raw[k] !== 'object') out[k] = String(raw[k]); });
    return out;
  }
  const imageRef = (r) => (isObj(r) && typeof r.key === 'string' ? { key: r.key, w: num(r.w), h: num(r.h) } : null);

  function normalize(raw) {
    const r = isObj(raw) ? raw : {};
    const out = blankInvoice();
    const text = {};
    TEXT_FIELDS.forEach((k) => { text[k] = out[k]; });
    Object.assign(out, strings(text, r));
    out.id = r.id ? String(r.id) : out.id;
    out.touched = !!r.touched;
    out.createdAt = num(r.createdAt) || out.createdAt;
    out.updatedAt = num(r.updatedAt) || out.updatedAt;
    out.autoNumber = typeof r.autoNumber === 'string' ? r.autoNumber : '';
    out.docType = oneOf(out.docType, Object.keys(DOC_TYPES), 'invoice');
    out.status = oneOf(out.status, STATUSES, 'none');
    out.terms = oneOf(out.terms, TERMS.map(String).concat('custom'), 'custom');
    if (!/^[A-Z]{3}$/.test(out.currency)) out.currency = DEFAULT_CURRENCY;
    out.showCodes = !!r.showCodes;
    out.showWords = !!r.showWords;
    out.business = strings(out.business, r.business);
    out.business.logo = imageRef(r.business && r.business.logo);
    out.signature = imageRef(r.signature);
    out.client = strings(out.client, r.client);
    out.discount = strings(out.discount, r.discount);
    out.design = strings(out.design, r.design);
    out.design.template = oneOf(out.design.template, Tpl.LIST.map((t) => t.id), 'classic');
    out.design.paper = oneOf(out.design.paper, Object.keys(PAPERS), DEFAULT_PAPER);
    const items = (Array.isArray(r.items) ? r.items : []).filter(isObj);
    out.items = (items.length ? items : [blankItem()]).map((it) => strings(blankItem(), it));
    out.taxes = (Array.isArray(r.taxes) ? r.taxes : []).filter(isObj).map((t) => strings({ id: uid(), label: TAX_NAME, rate: '' }, t));
    return out;
  }

  function labelsFor(i, T) {
    const d = DOC_TYPES[i.docType] || DOC_TYPES.invoice;
    const receipt = i.docType === 'receipt';
    let balance = d.balance;
    if (T.paid > 0 && balance === 'Total') balance = 'Balance';
    const dueValue = isInvoiceType(i.docType) && i.terms === '0' ? 'On receipt' : fmtDate(i.dueDate);
    return Object.assign({}, d, {
      balance, dueValue,
      headline: receipt ? 'Amount paid' : balance,
      headlineAmount: receipt ? T.paid : T.due,
      code: i.currency === 'INR' ? 'HSN/SAC' : 'Code',
      words: i.showWords ? Core.amountInWords(T.total, i.currency) : '',
    });
  }

  /* ---------- Storage ----------
     localStorage is shared by every open tab, so each save first picks up what
     other tabs wrote and then adds this tab's invoice. */
  const emptyStore = () => ({ v: 1, invoices: {}, assets: {}, currentId: null });
  const store = emptyStore();
  let inv = null;
  let lastRaw = null;
  let damagedRaw = null;
  let dirty = false;
  let saveTimer = 0;
  let saveErrorShown = false;

  function parseStore(raw) {
    const s = JSON.parse(raw);
    if (!isObj(s) || !isObj(s.invoices)) throw new Error('Not Billsheet data');
    const out = emptyStore();
    Object.keys(s.invoices).forEach((id) => {
      if (id !== '__proto__' && isObj(s.invoices[id])) out.invoices[id] = Object.assign(s.invoices[id], { id });
    });
    if (isObj(s.assets)) out.assets = s.assets;
    out.currentId = typeof s.currentId === 'string' ? s.currentId : null;
    return out;
  }

  /* Unreadable data is set aside, never overwritten, so it can still be recovered. */
  function setAside(raw) {
    damagedRaw = raw;
    try { localStorage.setItem(DAMAGED_KEY, raw); } catch (e) {
      try { localStorage.removeItem(STORE_KEY); localStorage.setItem(DAMAGED_KEY, raw); } catch (e2) { /* the toast still offers a download */ }
    }
  }

  function syncFromDisk() {
    let raw;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return; }
    if (raw === lastRaw) return;
    lastRaw = raw;
    let next = emptyStore();
    if (raw != null) {
      try { next = parseStore(raw); } catch (e) { setAside(raw); return; }
    }
    store.invoices = next.invoices;
    store.assets = Object.assign({}, store.assets, next.assets);
    store.currentId = next.currentId;
  }

  function hashStr(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'img' + (h >>> 0).toString(36) + s.length.toString(36);
  }

  /* The only function that writes. `change` edits the up-to-date store (and may
     point `inv` at another invoice). Returns false if the browser refused. */
  function commit(change) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    syncFromDisk();
    if (change) change();
    const stored = store.invoices[inv.id];
    if (dirty || !stored || (stored.updatedAt || 0) <= inv.updatedAt) store.invoices[inv.id] = inv;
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
      const raw = JSON.stringify(store);
      localStorage.setItem(STORE_KEY, raw);
      lastRaw = raw;
      dirty = false;
      saveErrorShown = false;
      setSaveState('saved');
      return true;
    } catch (e) {
      dirty = true;
      setSaveState('error');
      if (!saveErrorShown) {
        saveErrorShown = true;
        const full = e && /quota/i.test(`${e.name} ${e.message}`);
        toast(full
          ? "Couldn't save: this browser's storage is full. Back up, then delete old invoices or use a smaller logo."
          : "Couldn't save: this browser is blocking storage. Download a PDF before you close the page.", 'error');
      }
      return false;
    }
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    setSaveState('saving');
    saveTimer = setTimeout(() => commit(), 400);
  }
  function flushSave() { if (dirty) commit(); }
  function touch() { inv.touched = true; inv.updatedAt = Date.now(); dirty = true; scheduleSave(); }

  /* Another tab saved something: show it here too. */
  function onStorage(e) {
    if (e.key !== STORE_KEY && e.key !== null) return;
    syncFromDisk();
    const other = store.invoices[inv.id];
    if (other && !dirty && (other.updatedAt || 0) > inv.updatedAt) { inv = normalize(other); fillForm(); renderNow(); }
    if (drawer.open) renderList();
  }

  function setSaveState(state) {
    const el = $('#save-state');
    el.dataset.state = state;
    if (state === 'saved') { el.innerHTML = `${ICON.check}Saved`; el.title = 'Saved in this browser'; }
    else if (state === 'saving') { el.textContent = 'Saving…'; el.title = ''; }
    else if (state === 'error') { el.textContent = 'Not saved'; el.title = "This browser couldn't store your changes"; }
  }

  /* Every invoice the user has worked on, with the open one as it is on screen. */
  const savedInvoices = () => Object.values(Object.assign({}, store.invoices, inv ? { [inv.id]: inv } : {})).filter((i) => i.touched);
  const otherInvoices = () => savedInvoices().filter((i) => i.id !== inv.id);

  function setAutoNumber(target, others) {
    target.number = target.autoNumber = Core.nextNumber(others, target.docType);
  }
  function numberClash() {
    const n = Core.normNumber(inv.number);
    return !!n && otherInvoices().some((i) => Core.normNumber(i.number) === n && Core.seriesOf(i.docType) === Core.seriesOf(inv.docType));
  }

  const SAMPLE_EMAIL = 'hello@example.com';
  const isSample = (i) => i.business.email === SAMPLE_EMAIL;

  function newFrom(base) {
    const n = blankInvoice();
    if (base) {
      n.currency = base.currency;
      n.design = clone(base.design);
    }
    // The made-up sample business must not end up on a real invoice.
    if (base && !isSample(base)) {
      n.business = clone(base.business);
      n.terms = base.terms === 'custom' ? '14' : base.terms;
      n.docType = base.docType;
      n.showCodes = base.showCodes;
      n.showWords = base.showWords;
      n.taxes = base.taxes.map((t) => ({ id: uid(), label: t.label, rate: t.rate }));
      n.payment = base.payment;
      n.notes = base.notes;
      n.signature = base.signature ? clone(base.signature) : null;
      n.signName = base.signName;
      n.dueDate = addDays(n.issueDate, num(n.terms));
    }
    setAutoNumber(n, savedInvoices());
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
    const svg = file.type === 'image/svg+xml';
    if (svg && dataUrl.length < 150000) return { data: dataUrl, w, h };
    const s = svg ? maxSide / Math.max(w, h) : Math.min(1, maxSide / Math.max(w, h));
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
      imageError(target, '');
      toast(target === 'logo' ? 'Logo added' : 'Signature added');
    } catch (err) {
      const msg = err && err.message === 'type'
        ? "That file type isn't supported. Use a PNG, JPG, SVG or WebP image."
        : err && err.message === 'size'
          ? 'That image is over 8 MB. Choose a smaller file.'
          : "Couldn't read that image. Try a different file.";
      imageError(target, msg);
    }
  }

  function imageError(target, msg) {
    const el = $(target === 'logo' ? '#logo-error' : '#sign-error');
    el.textContent = msg;
    el.hidden = !msg;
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
      money: (n) => money(n, cur), rate: (n) => money(n, cur, 4), // unit prices can be fractions of a cent
      qty: (n) => qtyFmt.format(n), pct: (n) => pctFmt.format(num(n)),
      date: fmtDate, img: imgUrl,
    };
  }

  let renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; renderNow(); });
  }
  let stamped = null; // the invoice and status last on screen
  function renderNow() {
    const T = compute(inv);
    previewEl.innerHTML = Tpl.render(makeCtx(inv, T, { preview: true, edit: true }));
    const stampEl = $('.stamp', previewEl);
    if (stampEl && stamped && stamped.id === inv.id && stamped.status !== inv.status) stampEl.classList.add('lands');
    stamped = { id: inv.id, status: inv.status };
    fitPreview();
    updateEditorTotals(T);
    updateHeading();
    $('#sample-line').style.visibility = isEmpty(inv) ? '' : 'hidden'; // keeps its space, so fields don't jump while typing
    if (activeTab === 'design') queueThumbs();
  }

  /* The heading names the invoice being worked on. */
  function updateHeading() {
    const title = (DOC_TYPES[inv.docType] || DOC_TYPES.invoice).title;
    const client = inv.client.name.trim();
    const text = isEmpty(inv) ? 'Make an invoice as a PDF' : `${String(inv.number).trim() || title}${client ? ` for ${client}` : ''}`;
    const h = $('#editor-title');
    if (h.textContent !== text) { h.textContent = text; h.title = text; }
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

    $('#states').innerHTML = Rules.STATES.map((s) => `<option value="${esc(s)}"></option>`).join('');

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
  function fillInput(el, value) {
    if (el.type === 'radio') el.checked = String(value).toLowerCase() === el.value.toLowerCase();
    else if (el.type === 'checkbox') el.checked = !!value;
    else if (el.type === 'color') el.value = /^#[0-9a-f]{6}$/i.test(value) ? value : '#34309a';
    else el.value = value == null ? '' : value;
  }
  function setField(path, value) {
    $$(`[data-bind="${path}"]`, editorEl).forEach((el) => fillInput(el, value));
  }

  function fillForm() {
    const currencyEl = $('#currency');
    if (!Array.from(currencyEl.options).some((o) => o.value === inv.currency)) {
      currencyEl.insertAdjacentHTML('beforeend', `<option value="${esc(inv.currency)}">${esc(inv.currency)}</option>`);
    }
    $$('[data-bind]', editorEl).forEach((el) => fillInput(el, getPath(inv, el.dataset.bind)));
    autofilled = null;
    fillClientList();
    renderItemsEditor();
    renderTaxesEditor();
    updateImageFields();
    updateDocTypeUI();
    syncAccentUI();
    $('#editor-intro').classList.toggle('is-working', !isEmpty(inv));
    autogrowAll();
    resetErrors();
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
    const indian = REGION === 'IN' || inv.currency === 'INR';
    $('#supply-field').hidden = !indian && !has(inv.client.placeOfSupply);
    $('#codes-label').textContent = inv.currency === 'INR' ? 'Show HSN/SAC codes' : 'Show item codes';
  }

  /* ---------- Saved clients ----------
     Picking a client you've billed before fills in the rest of their details. */
  const CLIENT_FIELDS = ['email', 'phone', 'address', 'taxId', 'placeOfSupply'];
  let autofilled = null;
  function knownClients() {
    const map = new Map();
    otherInvoices().sort((a, b) => b.updatedAt - a.updatedAt).forEach((i) => {
      const c = i.client || {};
      const key = String(c.name || '').trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, c);
    });
    return map;
  }
  function fillClientList() {
    $('#client-names').innerHTML = Array.from(knownClients().values()).map((c) => `<option value="${esc(String(c.name).trim())}"></option>`).join('');
  }
  function autofillClient() {
    const c = inv.client;
    const put = (values) => CLIENT_FIELDS.forEach((k) => { c[k] = String(values[k] || ''); setField(`client.${k}`, c[k]); if (c[k]) visited.add(`client.${k}`); });
    // Still typing after a match ("Ram" on the way to "Ramesh"): take the details back out.
    if (autofilled && CLIENT_FIELDS.every((k) => c[k] === autofilled[k])) put({});
    autofilled = null;
    const match = knownClients().get(c.name.trim().toLowerCase());
    if (match && CLIENT_FIELDS.every((k) => !has(c[k])) && CLIENT_FIELDS.some((k) => has(match[k]))) {
      put(match);
      autofilled = clone(c);
    }
    autogrowAll();
    updateDocTypeUI();
  }

  /* ---------- Errors under the fields ----------
     A message appears when you leave a field, not while you're still typing, and
     goes away as soon as the value is right. js/rules.js decides what is wrong. */
  let shown = new Map();       // field key -> message on screen
  const visited = new Set();   // fields that are filled in and left, so may show one
  const leaving = [];          // fields just left, waiting for the click to finish
  let settled = false;         // true when new messages may appear on the next pass
  let instant = null;          // a field whose mistake is certain already

  function keyOf(el) {
    if (el.dataset.bind) return el.dataset.bind;
    const row = el.closest('[data-id]');
    if (row && el.dataset.itemField) return `item.${row.dataset.id}.${el.dataset.itemField}`;
    if (row && el.dataset.taxField) return `tax.${row.dataset.id}.${el.dataset.taxField}`;
    return null;
  }
  function fieldEl(key) {
    const m = /^(item|tax)\.(.+)\.(\w+)$/.exec(key);
    if (m) return $(`[data-id="${CSS.escape(m[2])}"] [data-${m[1]}-field="${m[3]}"]`, m[1] === 'item' ? itemsEl : taxesEl);
    return $(`[data-bind="${CSS.escape(key)}"]`, $('#panel-details'));
  }

  const problems = (T = compute(inv)) => Rules.check(inv, {
    totals: T, region: REGION, doc: DOC_TYPES[inv.docType], clash: numberClash(),
    money: (n) => money(n, inv.currency),
    incomplete: (key) => fieldEl(key).validity.badInput,
  });

  function paintError(key, text) {
    const el = fieldEl(key);
    if (!el) return;
    const id = `err-${key.replace(/[^\w-]/g, '_')}`;
    let note = document.getElementById(id);
    if (!text) {
      if (note) note.remove();
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
      return;
    }
    if (!note) {
      note = document.createElement('small');
      note.id = id;
      note.className = 'field-error';
      note.setAttribute('aria-hidden', 'true'); // read out through aria-describedby, not as part of the label
      note.style.order = 1 + ['description', 'code', 'qty', 'rate'].indexOf(el.dataset.itemField); // same order as the boxes
      el.closest('.item, .field, .sum-row, .tax-row').appendChild(note);
    }
    if (note.textContent !== text) note.textContent = text;
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', id);
  }

  function refreshErrors(T) {
    const next = new Map();
    problems(T).forEach((p) => {
      if (!next.has(p.key) && visited.has(p.key) && (settled || p.key === instant || shown.has(p.key))) next.set(p.key, p.text);
    });
    const fresh = Array.from(next).filter(([key, text]) => shown.get(key) !== text).map(([, text]) => text);
    new Set([...shown.keys(), ...next.keys()]).forEach((key) => paintError(key, next.get(key)));
    if (fresh.length) $('#error-live').textContent = fresh.join('. ');
    shown = next;
    settled = false;
    instant = null;
  }

  /* A different invoice is on screen: check what is filled in, stay quiet about blanks. */
  function resetErrors() {
    leaving.length = 0;
    visited.clear();
    $$('[data-bind], [data-item-field], [data-tax-field]', $('#panel-details')).forEach((el) => { if (has(el.value)) visited.add(keyOf(el)); });
    imageError('logo', '');
    imageError('signature', '');
    settled = true;
  }

  function leftField(e) {
    const key = keyOf(e.target);
    if (!key || (e.type === 'change' && e.target.type === 'date')) return; // a date changes with every digit of the year
    leaving.push(key);
    if (!pointerDown) setTimeout(settleLeft);
  }
  function settleLeft() {
    if (!leaving.length) return;
    leaving.splice(0).forEach((key) => visited.add(key));
    settled = true;
    refreshErrors();
  }
  /* A message pushes the page down. Wait for the click that left the field to
     finish, or the button under the pointer would move away and miss it. */
  let pointerDown = false;
  function trackPointer() {
    document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
    const up = () => { pointerDown = false; setTimeout(settleLeft, 50); };
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', up);
  }

  /* Before a PDF, print or share: list everything wrong or missing. Values the invoice
     can't use must be fixed. The rest is pointed out, and the user may carry on. */
  let pendingRun = null;
  function guard(run) {
    const list = problems();
    list.forEach((p) => visited.add(p.key));
    settled = true;
    refreshErrors();
    if (!list.length) { run(); return; }
    const blocked = list.some((p) => p.block);
    pendingRun = blocked ? null : run;
    $('#check-title').textContent = blocked ? `Fix ${list.length > 1 ? 'these' : 'this'} before you send` : 'Check before you send';
    $('[data-action="check-continue"]').hidden = blocked;
    $('#check-list').innerHTML = list.map((p) => `<li><button type="button" class="check-row" data-action="check-fix" data-key="${esc(p.key)}"><span><span class="check-field">${esc(p.label)}</span>${esc(p.text)}</span><span class="check-go">Fix</span></button></li>`).join('');
    $('#check-dialog').showModal();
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
    itemsEl.classList.toggle('has-code', inv.showCodes);
    const codeLabel = inv.currency === 'INR' ? 'HSN/SAC' : 'Code';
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
          ${inv.showCodes ? `<label class="mini"><span>${codeLabel}</span><input class="input" data-item-field="code" value="${esc(it.code)}" autocomplete="off"></label>` : ''}
          <label class="mini"><span>Qty</span><input class="input num" inputmode="decimal" autocomplete="off" data-item-field="qty" value="${esc(it.qty)}"></label>
          <label class="mini"><span>Rate</span><input class="input num" inputmode="decimal" autocomplete="off" data-item-field="rate" value="${esc(it.rate)}" placeholder="0.00"></label>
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
        <div class="suffix"><input class="input num" inputmode="decimal" autocomplete="off" data-tax-field="rate" value="${esc(t.rate)}" placeholder="0" aria-label="Tax ${i + 1} rate in percent"><span>%</span></div>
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
    $('#paid').placeholder = T.settled ? T.total.toFixed(digits(inv.currency)) : '0';
    $('#gst-split').hidden = !gstRow();
    refreshErrors(T);
  }

  /* Indian sales within one state show GST as two equal halves. */
  const gstRow = () => (inv.currency === 'INR' ? inv.taxes.find((t) => /^gst$/i.test(t.label.trim()) && isNumber(t.rate) && num(t.rate) > 0) : null);
  function splitGst() {
    const t = gstRow();
    if (!t) return;
    const half = String(round(num(t.rate) / 2, 4));
    inv.taxes.splice(inv.taxes.indexOf(t), 1, { id: uid(), label: 'CGST', rate: half }, { id: uid(), label: 'SGST', rate: half });
    touch();
    renderTaxesEditor();
    queueRender();
  }

  /* ---------- Editor events ---------- */
  function onEditorInput(e) {
    const t = e.target;
    if (t.matches('textarea.autogrow')) autogrow(t);

    const key = keyOf(t);
    if (key && !shown.has(key)) visited.delete(key); // being edited: wait until it's left again
    if (key && t.matches('.num') && /[^\d.,\s+-]/.test(t.value)) { visited.add(key); instant = key; }

    if (t.dataset.bind) {
      if (t.type === 'radio' && !t.checked) return;
      const path = t.dataset.bind;
      const oldType = inv.docType;
      let v = t.type === 'checkbox' ? t.checked : t.value;
      if (path === 'design.accent') v = v.toLowerCase();
      setPath(inv, path, v);

      if (path === 'issueDate' || path === 'terms') {
        if (inv.terms !== 'custom' && has(inv.issueDate)) { inv.dueDate = addDays(inv.issueDate, num(inv.terms)); setField('dueDate', inv.dueDate); }
      } else if (path === 'dueDate') {
        const match = TERMS.find((d) => addDays(inv.issueDate, d) === inv.dueDate);
        inv.terms = match != null ? String(match) : 'custom';
        setField('terms', inv.terms);
      } else if (path === 'docType') {
        if (inv.docType === 'receipt' || oldType === 'receipt') {
          inv.terms = inv.docType === 'receipt' ? '0' : '14';
          inv.dueDate = addDays(inv.issueDate, num(inv.terms));
          setField('terms', inv.terms);
          setField('dueDate', inv.dueDate);
        }
        // Quotes, invoices and receipts count separately. A number the user typed stays.
        if (Core.seriesOf(oldType) !== Core.seriesOf(inv.docType) && inv.number === inv.autoNumber) {
          setAutoNumber(inv, otherInvoices());
          setField('number', inv.number);
        }
        updateDocTypeUI();
      } else if (path === 'client.name') {
        autofillClient();
      } else if (path === 'showCodes') {
        renderItemsEditor();
      } else if (path === 'currency') {
        updateDocTypeUI();
        renderItemsEditor();
      } else if (path === 'business.taxLabel') {
        updateDocTypeUI();
      } else if (path === 'design.accent') {
        syncAccentUI();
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
      return;
    }
    leftField(e);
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
    else el = fieldEl(key);
    if (!el) return;
    if (isNarrow()) setView('edit');
    if (activeTab !== 'details') setTab('details');
    const target = el.closest('.field, .drop, .item, .sum-row, .tax-row') || el;
    target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  }

  /* ---------- Invoices list ---------- */
  let listFilter = 'all';
  const FILTERS = [['all', 'All'], ['open', 'Unpaid'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['draft', 'Drafts'], ['quote', 'Quotes']];
  const isQuoteType = (t) => ['quote', 'estimate', 'proforma'].includes(t);

  function listStatus(i, T) {
    if (isQuoteType(i.docType)) return ['quote', DOC_TYPES[i.docType].title];
    if (i.docType === 'receipt') return ['paid', 'Receipt'];
    if (i.status === 'draft') return ['draft', 'Draft'];
    if (T.settled || (T.total > 0 && T.due <= 0)) return ['paid', 'Paid'];
    if (i.status === 'overdue' || (has(i.dueDate) && i.dueDate < todayISO() && T.due > 0)) return ['overdue', 'Overdue'];
    return ['open', T.paid > 0 ? 'Part paid' : 'Unpaid'];
  }
  const inFilter = (cls, f) => f === 'all' || cls === f || (f === 'open' && cls === 'overdue');

  function sumByCurrency(rows) {
    const sums = {};
    rows.forEach(({ i, T }) => { sums[i.currency] = (sums[i.currency] || 0) + T.due; });
    return Object.keys(sums).map((c) => money(sums[c], c)).join(' + ');
  }

  function renderList() {
    pendingDelete.forEach((timer) => clearTimeout(timer));
    pendingDelete.clear();
    const q = $('#list-search').value.trim().toLowerCase();
    const all = savedInvoices().sort((a, b) => b.updatedAt - a.updatedAt).map((raw) => {
      const i = normalize(raw), T = compute(i);
      const [cls, label] = listStatus(i, T);
      return { i, T, cls, label };
    });

    const count = (f) => all.filter((r) => inFilter(r.cls, f)).length;
    if (!count(listFilter)) listFilter = 'all';
    $('#list-filters').innerHTML = all.length < 2 ? '' : FILTERS.filter(([f]) => count(f)).map(([f, name]) =>
      `<button type="button" class="chip" data-action="filter" data-filter="${f}" aria-pressed="${f === listFilter}">${name} <span>${count(f)}</span></button>`).join('');
    const owed = all.filter((r) => inFilter(r.cls, 'open') && r.T.due > 0);
    const late = owed.filter((r) => r.cls === 'overdue');
    $('#list-owed').hidden = !owed.length;
    $('#list-owed').innerHTML = owed.length
      ? `<span>Owed to you</span><strong>${esc(sumByCurrency(owed))}</strong>${late.length ? `<span class="late">${esc(sumByCurrency(late))} overdue</span>` : ''}` : '';
    updateBackupNote(all.length);

    const rows = all.filter((r) => inFilter(r.cls, listFilter) && (!q || `${r.i.number} ${r.i.client.name}`.toLowerCase().includes(q)));
    const listEl = $('#inv-list');
    if (!rows.length) {
      listEl.innerHTML = `<li class="inv-empty">${all.length ? 'No invoices match that search.' : 'Invoices you create will show up here.'}</li>`;
      return;
    }
    listEl.innerHTML = rows.map(({ i, T, cls, label }) => {
      const current = i.id === inv.id;
      const id = esc(i.id);
      let next = '';
      if (cls === 'quote') next = `<button type="button" class="mini-btn" data-action="convert" data-id="${id}">Make invoice</button>`;
      else if (cls === 'open' || cls === 'overdue') next = `<button type="button" class="mini-btn" data-action="mark-paid" data-id="${id}">Mark paid</button>`;
      else if (i.status === 'paid' && i.docType !== 'receipt') next = `<button type="button" class="mini-btn" data-action="mark-unpaid" data-id="${id}">Undo paid</button>`;
      return `<li class="inv-row${current ? ' is-current' : ''}">
        <button type="button" class="inv-open" data-action="open" data-id="${id}"${current ? ' aria-current="true"' : ''}>
          <span class="inv-num">${esc(i.number || 'No number')}</span>
          <span class="inv-amt">${esc(money(T.total, i.currency))}</span>
          <span class="inv-client">${esc(has(i.client.name) ? i.client.name : 'No client yet')}</span>
          <span class="inv-date">${esc(fmtDate(i.issueDate))}</span>
        </button>
        <div class="inv-row-foot">
          <span class="status status-${cls}">${esc(label)}</span>
          ${next}
          <button type="button" class="mini-btn" data-action="duplicate" data-id="${id}">Duplicate</button>
          <button type="button" class="mini-btn danger" data-action="delete" data-id="${id}">Delete</button>
        </div>
      </li>`;
    }).join('');
  }

  function openDrawer() {
    flushSave();
    syncFromDisk();
    $('#list-search').value = '';
    renderList();
    drawer.showModal();
  }

  /* Point the editor at another invoice. `pick` runs against the latest saved data. */
  function show(pick, message) {
    flushSave();
    commit(() => {
      const next = pick();
      if (!inv.touched && inv.id !== next.id) delete store.invoices[inv.id];
      inv = next;
    });
    if (drawer.open) drawer.close();
    fillForm();
    renderNow();
    editorEl.scrollTop = 0;
    if (message) toast(message);
  }

  function openInvoice(id) {
    if (id === inv.id || !store.invoices[id]) { drawer.close(); return; }
    show(() => normalize(store.invoices[id]), `Opened ${store.invoices[id].number || 'invoice'}`);
  }

  function copyInvoice(id, toInvoice) {
    flushSave();
    syncFromDisk();
    const src = store.invoices[id];
    if (!src) return;
    const copy = normalize(clone(src));
    copy.id = uid();
    if (toInvoice) {
      copy.docType = 'invoice';
      if (!has(copy.reference)) copy.reference = copy.number;
    }
    copy.issueDate = todayISO();
    if (copy.terms === 'custom') copy.terms = '14';
    copy.dueDate = addDays(copy.issueDate, num(copy.terms));
    copy.status = 'none';
    copy.paid = '';
    copy.touched = true;
    copy.createdAt = copy.updatedAt = Date.now();
    setAutoNumber(copy, savedInvoices());
    show(() => copy, toInvoice ? `Created ${copy.number} from ${src.number || 'the quote'}` : `Duplicated as ${copy.number}`);
  }

  function setPaid(id, paid) {
    const status = paid ? 'paid' : 'none';
    if (id === inv.id) {
      inv.status = status;
      touch();
      commit();
      fillForm();
      renderNow();
    } else {
      commit(() => { const i = store.invoices[id]; if (i) { i.status = status; i.updatedAt = Date.now(); } });
    }
    renderList();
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
    flushSave();
    let removed = null;
    const images = {};
    const wasOpen = id === inv.id;
    commit(() => {
      removed = store.invoices[id];
      if (!removed) return;
      [removed.business && removed.business.logo, removed.signature].forEach((r) => { if (r && store.assets[r.key]) images[r.key] = store.assets[r.key]; });
      delete store.invoices[id];
      if (wasOpen) {
        const rest = Object.values(store.invoices).filter((i) => i.touched).sort((a, b) => b.updatedAt - a.updatedAt);
        const old = normalize(removed);
        inv = rest.length ? normalize(rest[0]) : (inv = null, newFrom(old));
      }
    });
    if (wasOpen) { fillForm(); renderNow(); }
    renderList();
    if (!removed) return;
    toast(`Deleted ${removed.number || 'invoice'}`, '', {
      label: 'Undo',
      run: () => {
        commit(() => { store.invoices[id] = removed; Object.assign(store.assets, images); });
        if (drawer.open) renderList();
        toast(`Restored ${removed.number || 'invoice'}`);
      },
    });
  }

  function newInvoice() {
    flushSave();
    syncFromDisk();
    const n = newFrom(inv);
    show(() => n, `Started ${n.number}.${has(n.business.name) ? ' Your business details carried over.' : ''}`);
    setTab('details');
    if (isNarrow()) setView('edit');
    window.scrollTo(0, 0);
  }

  /* ---------- Backup, restore and spreadsheet export ---------- */
  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  function updateBackupNote(count) {
    let last = 0;
    try { last = num(localStorage.getItem(BACKUP_KEY)); } catch (e) { /* ignore */ }
    const stale = count >= 3 && Date.now() - last > 30 * 864e5;
    const el = $('#backup-note');
    el.classList.toggle('is-stale', stale);
    el.textContent = `Saved in this browser only. ${last ? `Last backup: ${dateFmt.format(new Date(last))}.` : 'No backup yet.'}${stale ? ' Back up so clearing your browser can\'t erase them.' : ''}`;
  }

  function backUp() {
    flushSave();
    syncFromDisk();
    const invoices = {};
    savedInvoices().forEach((i) => { invoices[i.id] = i; });
    const count = Object.keys(invoices).length;
    if (!count) { toast('There are no invoices to back up yet.'); return; }
    const data = { app: 'billsheet', v: 1, exportedAt: new Date().toISOString(), invoices, assets: store.assets };
    saveBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `billsheet-backup-${todayISO()}.json`);
    try { localStorage.setItem(BACKUP_KEY, String(Date.now())); } catch (e) { /* ignore */ }
    renderList();
    toast(`Backed up ${count} ${count === 1 ? 'invoice' : 'invoices'}. Keep the file somewhere safe.`);
  }

  async function restoreBackup(file) {
    let data;
    try { data = parseStore(await file.text()); }
    catch (e) { toast("That file isn't a Billsheet backup.", 'error'); return; }
    flushSave();
    let restored = 0, kept = 0;
    const ok = commit(() => {
      Object.keys(data.assets).forEach((k) => {
        const v = data.assets[k];
        if (!store.assets[k] && typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/.test(v)) store.assets[k] = v;
      });
      Object.values(data.invoices).forEach((raw) => {
        const i = normalize(raw);
        i.touched = true;
        const mine = i.id === inv.id ? inv : store.invoices[i.id];
        if (mine && mine.touched && mine.updatedAt >= i.updatedAt) { kept++; return; }
        store.invoices[i.id] = i;
        if (i.id === inv.id) inv = i;
        restored++;
      });
      if (!inv.touched && restored) {
        // A fresh start: carry the business details over from the newest restored invoice.
        const latest = Object.values(store.invoices).filter((i) => i.touched).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        delete store.invoices[inv.id];
        inv = newFrom(normalize(latest));
      }
    });
    fillForm();
    renderNow();
    renderList();
    if (!ok) return;
    toast(restored
      ? `Restored ${restored} ${restored === 1 ? 'invoice' : 'invoices'}.${kept ? ` ${kept} already here ${kept === 1 ? 'was' : 'were'} up to date.` : ''}`
      : 'Everything in that backup is already here.');
  }

  function exportCsv() {
    flushSave();
    const rows = savedInvoices().map(normalize).sort((a, b) => (a.issueDate < b.issueDate ? -1 : 1));
    if (!rows.length) { toast('There are no invoices to export yet.'); return; }
    const cell = (v) => {
      if (typeof v === 'number') return String(v);
      let s = String(v || '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops a spreadsheet running it as a formula
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = ['Number', 'Type', 'Issue date', 'Due date', 'Client', 'Client tax ID', 'Currency', 'Subtotal', 'Discount', 'Tax', 'Shipping', 'Total', 'Paid', 'Balance', 'Status'];
    const lines = [head].concat(rows.map((i) => {
      const T = compute(i);
      return [i.number, DOC_TYPES[i.docType].title, i.issueDate, i.dueDate, i.client.name, i.client.taxId, i.currency,
        T.subtotal, T.discount, T.taxTotal, T.shipping, T.total, T.paid, T.due, listStatus(i, T)[1]];
    }));
    saveBlob(new Blob(['\ufeff' + lines.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }), `billsheet-invoices-${todayISO()}.csv`);
    toast(`Exported ${rows.length} ${rows.length === 1 ? 'invoice' : 'invoices'} for your spreadsheet`);
  }

  /* ---------- Sample data ---------- */
  const SAMPLE_SCALE = { INR: 80, PKR: 250, BDT: 110, LKR: 300, NPR: 130, JPY: 150, KRW: 1300, IDR: 15000, NGN: 1500, KES: 130, PHP: 55, THB: 35, ZAR: 18, MXN: 17, EGP: 48, TRY: 34, CNY: 7, HKD: 8, SEK: 10, NOK: 10, DKK: 7, BRL: 5, GHS: 13, PLN: 4, AED: 4, SAR: 4, MYR: 4 };
  function loadSample() {
    const s = SAMPLE_SCALE[inv.currency] || 1;
    const r = (n) => String(Math.round(n * s));
    const india = inv.currency === 'INR';
    Object.assign(inv.business, {
      name: 'Fernleaf Studio', email: SAMPLE_EMAIL, phone: india ? '+91 98765 43210' : '+1 555 0142',
      address: india ? '14 Lake View Road\nUdaipur 313001' : '18 Harbour Street\nSpringfield 40210', website: 'www.example.com',
    });
    Object.assign(inv.client, {
      name: 'Brightside Bakery', email: 'accounts@example.com', phone: '',
      address: india ? '7 Mill Lane\nJaipur 302001' : '7 Mill Lane\nRiverside 40388',
    });
    inv.items = [
      { id: uid(), description: 'Brand identity design\nLogo, color palette and type system', qty: '1', rate: r(1200) },
      { id: uid(), description: 'Website design\nHome, menu, about and contact pages', qty: '4', rate: r(350) },
      { id: uid(), description: 'Social media templates', qty: '10', rate: r(25) },
    ];
    if (!inv.taxes.length) inv.taxes = [{ id: uid(), label: india ? 'GST' : TAX_NAME, rate: india ? '18' : '10' }];
    inv.payment = 'Bank transfer\nAccount name: Fernleaf Studio\nAccount no.: 0000 1234 5678';
    inv.notes = 'Thank you for your business. Please include the invoice number with your payment.';
    inv.signName = india ? 'Ananya Rao' : 'Alex Morgan';
    touch();
    fillForm();
    renderNow();
    toast('Sample details added. Replace them with your own.');
  }

  /* ---------- PDF, share and print ---------- */
  const finalHtml = () => Tpl.render(makeCtx(inv, compute(inv), { preview: false, edit: false }));

  function fileName() {
    const d = DOC_TYPES[inv.docType] || DOC_TYPES.invoice;
    const base = [d.title, inv.number, inv.client.name].filter(has).join(' ');
    return (base.replace(/[\\/:*?"<>|#%]+/g, '-').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '').slice(0, 90) || 'invoice') + '.pdf';
  }

  let exporting = false;
  async function makePdf(btn) {
    if (exporting) return null;
    if (!Pdf.available()) {
      toast('The PDF tool didn\'t load. Check your internet connection, or use Print and choose "Save as PDF".', 'error');
      return null;
    }
    exporting = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      flushSave();
      const d = DOC_TYPES[inv.docType] || DOC_TYPES.invoice;
      const name = fileName();
      const pdf = await Pdf.build({
        html: finalHtml(), paper: PAPERS[inv.design.paper] || PAPERS.a4,
        title: `${d.title} ${inv.number}`.trim(), author: inv.business.name, creator: APP_NAME,
      });
      return Object.assign(pdf, { name });
    } catch (err) {
      console.error(err);
      toast('Couldn\'t create the PDF. Try again, or use Print and choose "Save as PDF".', 'error');
      return null;
    } finally {
      btn.removeAttribute('aria-busy');
      exporting = false;
    }
  }

  async function downloadPdf() {
    const btn = $('#download-btn');
    const label = $('.btn-text', btn);
    const oldLabel = label.innerHTML;
    if (!exporting) label.textContent = window.innerWidth < 640 ? 'Creating…' : 'Creating PDF…';
    const pdf = await makePdf(btn);
    if (!exporting) label.innerHTML = oldLabel;
    if (!pdf) return;
    saveBlob(pdf.blob, pdf.name);
    toast(pdf.pages > 1 ? `PDF downloaded (${pdf.pages} pages)` : 'PDF downloaded');
    // Ask the browser not to clear this site's data when disk space runs low.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  /* Send the PDF through the device's share menu (WhatsApp, email and so on). */
  const canShare = (() => {
    try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }); }
    catch (e) { return false; }
  })();
  let shareReady = null;
  async function sharePdf() {
    const key = JSON.stringify(inv);
    if (!shareReady || shareReady.key !== key) {
      const pdf = await makePdf($('#share-btn'));
      if (!pdf) return;
      shareReady = { key, file: new File([pdf.blob], pdf.name, { type: 'application/pdf' }) };
    }
    try {
      await navigator.share({ files: [shareReady.file], title: shareReady.file.name.replace(/\.pdf$/, '') });
    } catch (e) {
      if (e.name === 'AbortError') return;
      // Some phones only allow sharing straight after a tap, and drawing the PDF used that up.
      if (e.name === 'NotAllowedError') toast('Your PDF is ready.', '', { label: 'Share now', run: sharePdf });
      else toast("Couldn't open the share menu. Download the PDF and send it instead.", 'error');
    }
  }

  const pageTitle = document.title;
  function fillPrintRoot() {
    const paper = PAPERS[inv.design.paper] || PAPERS.a4;
    $('#print-root').innerHTML = finalHtml();
    $('#page-style').textContent = `@page { size: ${paper.css} portrait; margin: 12mm 0; } @page :first { margin-top: 0; }`;
    document.title = fileName().replace(/\.pdf$/, ''); // the name "Save as PDF" suggests
  }
  async function printInvoice() {
    fillPrintRoot();
    await Pdf.waitAssets($('#print-root'));
    window.print();
  }

  /* ---------- Toast ---------- */
  let toastTimer = 0;
  function toast(message, tone, action) {
    const el = $('#toast');
    // An open dialog covers the page, so show the message inside it.
    (drawer.open ? drawer : document.body).appendChild(el);
    el.textContent = message;
    el.dataset.tone = tone || '';
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-btn';
      b.textContent = action.label;
      b.addEventListener('click', () => { el.classList.remove('show'); action.run(); });
      el.appendChild(b);
    }
    el.classList.toggle('has-action', !!action);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 8000 : tone === 'error' ? 6000 : 3000);
  }

  /* ---------- Wire up ---------- */
  function bind() {
    editorEl.addEventListener('input', onEditorInput);
    editorEl.addEventListener('change', onEditorChange);
    editorEl.addEventListener('focusout', leftField);
    trackPointer();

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
    // A file dropped anywhere else should not navigate away. Dragging text still works.
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      const a = el.dataset.action;
      switch (a) {
        case 'open-list': openDrawer(); break;
        case 'close-list': drawer.close(); break;
        case 'new': newInvoice(); break;
        case 'print': guard(printInvoice); break;
        case 'download': guard(downloadPdf); break;
        case 'share': guard(sharePdf); break;
        case 'check-fix': $('#check-dialog').close(); focusField(el.dataset.key); break;
        case 'check-close': $('#check-dialog').close(); break;
        case 'check-continue': $('#check-dialog').close(); if (pendingRun) pendingRun(); break;
        case 'filter': listFilter = el.dataset.filter; renderList(); break;
        case 'convert': copyInvoice(el.dataset.id, true); break;
        case 'mark-paid': setPaid(el.dataset.id, true); break;
        case 'mark-unpaid': setPaid(el.dataset.id, false); break;
        case 'backup': backUp(); break;
        case 'export-csv': exportCsv(); break;
        case 'split-gst': splitGst(); break;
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
        case 'remove-logo': imageError('logo', ''); inv.business.logo = null; touch(); updateImageFields(); queueRender(); break;
        case 'remove-signature': imageError('signature', ''); inv.signature = null; touch(); updateImageFields(); queueRender(); break;
        case 'template':
          inv.design.template = el.dataset.template;
          $$('.thumb', thumbsEl).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
          touch(); queueRender();
          break;
        case 'open': openInvoice(el.dataset.id); break;
        case 'duplicate': copyInvoice(el.dataset.id, false); break;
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
    drawer.addEventListener('close', () => document.body.appendChild($('#toast')));
    $('#list-search').addEventListener('input', renderList);
    $('#restore-input').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) restoreBackup(f);
    });

    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); if (commit()) toast('Saved in this browser'); }
      else if (k === 'p') { e.preventDefault(); if (!$('dialog[open]')) guard(printInvoice); }
    });
    // Covers printing from the browser's own menu, which would otherwise give a blank page.
    window.addEventListener('beforeprint', () => { if (!$('#print-root').firstChild) fillPrintRoot(); });
    window.addEventListener('afterprint', () => { $('#print-root').innerHTML = ''; document.title = pageTitle; });

    if ('ResizeObserver' in window) new ResizeObserver(() => fitPreview()).observe(deskEl);
    else window.addEventListener('resize', fitPreview);
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => { fitPreview(); autogrowAll(); });

    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
    window.addEventListener('beforeunload', (e) => { flushSave(); if (dirty) e.preventDefault(); });
  }

  function init() {
    buildStatic();
    syncFromDisk();
    const recent = Object.values(store.invoices).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    const saved = (store.currentId && store.invoices[store.currentId]) || recent;
    inv = saved ? normalize(saved) : blankInvoice();
    $('#share-btn').hidden = !canShare;
    document.body.classList.toggle('can-share', canShare);
    bind();
    fillForm();
    renderNow();
    commit();
    if (damagedRaw) {
      const raw = damagedRaw;
      toast("Your saved invoices couldn't be read, so they were set aside.", 'error', {
        label: 'Download a copy',
        run: () => saveBlob(new Blob([raw], { type: 'text/plain' }), `billsheet-damaged-${todayISO()}.txt`),
      });
    }
    // Lets the app open without a connection once it's on a real site.
    if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  init();
})();
