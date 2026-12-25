/* Invoice maths and numbering. No page access here, so it is easy to check. */
window.BillsheetCore = (function () {
  'use strict';

  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const has = (v) => v != null && String(v).trim() !== '';

  /* 1500, 99.50, 1,500 and 1,12,000 are numbers. "12abc" and "12,50" are not. */
  const isNumber = (v) => /^[+-]?(?=\.?\d)(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})?(?:\.\d*)?$/.test(String(v == null ? '' : v).trim());
  const amountOf = (v) => (isNumber(v) ? num(v) : 0);

  /* Decimal places a currency uses: 2 for INR and USD, 0 for JPY, 3 for KWD. */
  const digitCache = {};
  function digits(cur) {
    if (digitCache[cur] == null) {
      try { digitCache[cur] = new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; }
      catch (e) { digitCache[cur] = 2; }
    }
    return digitCache[cur];
  }

  /* Round half away from zero on the decimal value, so 10.075 gives 10.08
     (plain floating point gives 10.07) and -10.075 gives -10.08. */
  function round(n, places) {
    const abs = Number(Math.abs(n).toPrecision(14));
    if (!Number.isFinite(abs) || abs < 1e-6) return 0;
    if (abs >= 1e15) return n;
    const r = Number(Math.round(Number(`${abs}e${places}`)) + `e-${places}`);
    return n < 0 && r ? -r : r;
  }

  /* An invoice stamped Paid, or a receipt with no amount entered, is paid in full. */
  const isSettled = (i) => i.status === 'paid' || (i.docType === 'receipt' && !has(i.paid));

  function compute(i) {
    const r = (n) => round(n, digits(i.currency));
    const items = i.items.map((it) => {
      const qty = amountOf(it.qty), rate = amountOf(it.rate);
      return { id: it.id, description: it.description || '', code: it.code || '', qty, rate, amount: r(qty * rate) };
    });
    const subtotal = r(items.reduce((s, it) => s + it.amount, 0));
    const base = Math.max(subtotal, 0);
    const value = Math.max(0, amountOf(i.discount.value));
    const discountPct = Math.min(value, 100);
    const discount = r(i.discount.type === 'percent' ? (base * discountPct) / 100 : Math.min(value, base));
    const taxable = r(subtotal - discount);
    const taxes = i.taxes.map((t) => ({ label: t.label, rate: amountOf(t.rate), blank: !has(t.rate), amount: r((taxable * amountOf(t.rate)) / 100) }));
    const taxTotal = r(taxes.reduce((s, t) => s + t.amount, 0));
    const shipping = r(Math.max(0, amountOf(i.shipping)));
    const total = r(taxable + taxTotal + shipping);
    const settled = isSettled(i);
    let paid = r(Math.max(0, amountOf(i.paid)));
    if (settled && paid < total) paid = total;
    return { items, subtotal, discount, discountPct, taxable, taxes, taxTotal, shipping, total, paid, settled, due: r(total - paid) };
  }

  /* ---------- Numbering ----------
     Invoices, quotes, estimates and so on each count up on their own. */
  const PREFIX = { invoice: 'INV-', proforma: 'PRO-', quote: 'QUO-', estimate: 'EST-', receipt: 'REC-' };
  const seriesOf = (docType) => (PREFIX[docType] ? docType : 'invoice');
  const normNumber = (s) => String(s || '').trim().toLowerCase();

  function nextNumber(invoices, docType) {
    const series = seriesOf(docType);
    const parse = (i) => /^(.*?)(\d+)(\D*)$/.exec(String(i.number || '').trim());
    const mine = invoices.filter((i) => seriesOf(i.docType) === series && parse(i))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const taken = new Set(invoices.map((i) => normNumber(i.number)));
    let prefix = PREFIX[series], suffix = '', width = 4, last = BigInt(0);
    if (mine.length) {
      // Follow the newest one's style, then continue from the highest number in that style.
      const style = parse(mine[0]);
      prefix = style[1]; suffix = style[3]; width = style[2].length;
      mine.map(parse).forEach((m) => {
        if (m[1] === prefix && m[3] === suffix && BigInt(m[2]) > last) last = BigInt(m[2]);
      });
    }
    let candidate;
    do {
      last += BigInt(1);
      candidate = prefix + String(last).padStart(width, '0') + suffix;
    } while (taken.has(normNumber(candidate)));
    return candidate;
  }

  /* ---------- Amount in words ---------- */
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const LAKHS = [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']];
  const MILLIONS = [[1e12, 'Trillion'], [1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];

  function below1000(n) {
    const out = [];
    if (n >= 100) { out.push(`${ONES[Math.floor(n / 100)]} Hundred`); n %= 100; }
    if (n >= 20) out.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
    else if (n) out.push(ONES[n]);
    return out.join(' ');
  }
  function wholeWords(n, groups) {
    if (!n) return 'Zero';
    const out = [];
    groups.forEach(([size, name]) => {
      const q = Math.floor(n / size);
      if (q) { out.push(`${q < 1000 ? below1000(q) : wholeWords(q, groups)} ${name}`); n %= size; }
    });
    if (n) out.push(below1000(n));
    return out.join(' ');
  }
  function amountInWords(amount, cur) {
    const abs = Math.abs(amount);
    if (!(abs < 1e15)) return '';
    const d = digits(cur);
    const [whole, minor = ''] = abs.toFixed(d).split('.');
    const groups = ['INR', 'PKR', 'BDT', 'NPR'].includes(cur) ? LAKHS : MILLIONS;
    const sign = amount < 0 ? 'Minus ' : '';
    const words = wholeWords(Number(whole), groups);
    if (cur === 'INR') return `${sign}Rupees ${words}${Number(minor) ? ` and ${below1000(Number(minor))} Paise` : ''} Only`;
    return `${sign}${cur} ${words}${Number(minor) ? ` and ${minor}/${10 ** d}` : ''} Only`;
  }

  return { num, has, isNumber, digits, round, compute, isSettled, seriesOf, normNumber, nextNumber, amountInWords };
})();
