/* What counts as a valid value in each field, and the message to show when it isn't.
   No page access here, so it is easy to check.

   check() returns a list of { key, label, text, block }. `block` marks a value the
   invoice can't use as typed (letters in a price, a discount over 100%). Everything
   else is pointed out, but the user may still carry on. */
window.BillsheetRules = (function () {
  'use strict';

  const { num, has, digits, isNumber } = window.BillsheetCore;

  /* GST state codes, for GSTINs and the place of supply. */
  const STATE_CODES = {
    '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
    '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim',
    12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam',
    19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat',
    26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep',
    32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman and Nicobar Islands', 36: 'Telangana',
    37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory', 96: 'Other country',
  };
  const STATES = Object.values(STATE_CODES).sort((a, b) => /^Other/.test(a) - /^Other/.test(b) || a.localeCompare(b));

  /* ---------- One kind of value each. '' means it's fine. ---------- */
  const DOMAIN = '(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?\\.)+(?:\\p{L}{2,}|xn--[a-z0-9-]+)';
  const EMAIL = new RegExp(`^[^\\s@,;:<>()"\\[\\]\\\\.]+(?:\\.[^\\s@,;:<>()"\\[\\]\\\\.]+)*@${DOMAIN}$`, 'iu');
  const WEBSITE = new RegExp(`^(?:https?://)?${DOMAIN}(?::\\d{2,5})?(?:[/?#]\\S*)?$`, 'iu');

  function email(v) {
    const t = v.trim();
    if (EMAIL.test(t)) return '';
    if ((t.match(/@/g) || []).length > 1 || /[\s,;]/.test(t)) return 'Enter one email address, without spaces';
    return 'Enter an email like name@example.com';
  }

  const website = (v) => (WEBSITE.test(v.trim()) ? '' : 'Enter a web address like www.example.com');
  const name = (v) => (/\p{L}/u.test(v) ? '' : 'A name needs letters, not only numbers or symbols');

  function phone(v, indian) {
    // "98765 43210 / 98765 43211" is two numbers, and "2345678/79" is one with a second line.
    const parts = v.split(/[,;/]|\bor\b/i).map((p) => p.trim()).filter(Boolean);
    const numbers = parts.filter((p, i) => i === 0 || p.replace(/\D/g, '').length > 4 || /[^\d\s]/.test(p));
    for (const p of numbers.length ? numbers : [v]) {
      const main = p.replace(/\s*\(?(?:extn?|x)\.?\s*\d{1,6}\)?$/i, '');
      if (/[^\d\s+().-]/.test(main) || !/^\(?\+?[^+]*$/.test(main) || !/\d/.test(main)) {
        return `Use numbers only, like ${indian ? '+91 98765 43210' : '+1 555 010 0142'}`;
      }
      const d = main.replace(/\D/g, '');
      const n = d.length;
      if (/^\(?\+/.test(main) || d.startsWith('00')) {
        const intl = d.replace(/^00/, '');
        if (intl.startsWith('91') ? !/^910?\d{10}$/.test(intl) : intl.length < 7 || intl.length > 15) {
          return intl.startsWith('91') ? `Enter 10 digits after +91. This has ${Math.max(0, intl.length - 2)}`
            : `A phone number has 7 to 15 digits. This has ${intl.length}`;
        }
      } else if (indian) {
        const ok = n === 7 || n === 8 || n === 10 || (n === 11 && /^[01]/.test(d)) || (n === 12 && d.startsWith('91'));
        if (!ok) return `Indian numbers have 10 digits. This has ${n}${n > 10 ? '. For another country, start with +' : ''}`;
      } else if (n < 7 || n > 15) return `A phone number has 7 to 15 digits. This has ${n}`;
    }
    return '';
  }

  /* The last character of a GSTIN is worked out from the first 14, so typing mistakes show. */
  const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstinCheckChar(g) {
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      const p = CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
      sum += Math.floor(p / 36) + (p % 36);
    }
    return CHARS[(36 - (sum % 36)) % 36];
  }
  function gstin(v) {
    const g = v.replace(/[\s-]/g, '').toUpperCase();
    if (/[^0-9A-Z]/.test(g)) return 'A GSTIN has only letters and numbers';
    if (g.length !== 15) return `A GSTIN has 15 characters. This has ${g.length}`;
    // Tax deductors, e-commerce operators, embassies and foreign suppliers have their own patterns.
    if (/^\d{2}[A-Z]{4}[A-Z0-9]\d{4}[A-Z][1-9A-Z][CDS][0-9A-Z]$/.test(g) || /^\d{4}[A-Z]{3}\d{5}(UN|ON|NR|OS)[0-9A-Z]$/.test(g)) return '';
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return "This isn't a GSTIN. The pattern is 22AAAAA0000A1Z5";
    if (!STATE_CODES[g.slice(0, 2)] && !['25', '28', '99'].includes(g.slice(0, 2))) return `A GSTIN can't start with ${g.slice(0, 2)}. Use your 2-digit state code`;
    if (gstinCheckChar(g) !== g[14]) return 'A character in this GSTIN is mistyped. Check each one';
    return '';
  }
  function taxId(v, label, indian) {
    const t = v.trim();
    if (/^(urp|un-?registered( person)?|n\/?a|nil|none|applied( for)?|-+)$/i.test(t)) return '';
    if (indian && /^gst/i.test(label)) return gstin(t);
    if (indian && /^pan\b/i.test(label)) return /^[A-Z]{5}\d{4}[A-Z]$/i.test(t.replace(/\s/g, '')) ? '' : 'A PAN has 10 characters, like AAAAA0000A';
    return /\d/.test(t) && !/[^\p{L}\p{N}\s./-]/u.test(t) && t.length >= 4 ? '' : "This doesn't look like a tax number";
  }

  const plain = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
  const STATE_KEYS = new Set(STATES.map(plain).concat('outsideindia', 'export', 'orissa', 'pondicherry', 'newdelhi', 'uttaranchal', 'othercountries'));
  const state = (v) => (STATE_KEYS.has(plain(v)) ? '' : 'Choose a state from the list, or Other country');

  function hsn(v) {
    const t = v.replace(/[\s.]/g, '');
    return /^(\d{4}|\d{6}|\d{8})$/.test(t) ? '' : 'An HSN/SAC code has 4, 6 or 8 digits';
  }

  const hard = (text) => ({ text, block: true });
  const soft = (text) => ({ text, block: false });

  function number(v, label, { like = '100', min = -Infinity, max = Infinity, places = 4, over = '' } = {}) {
    const t = String(v).trim();
    if (!isNumber(t)) {
      return hard(/^[+-]?\d+,\d{1,2}$/.test(t) ? `Use a dot for decimals, like ${t.replace(',', '.')}` : `${label} must be a number, like ${like}`);
    }
    const n = num(t);
    if (n < min) return hard(`${label} can't be negative`);
    if (n > max) return hard(over);
    if (Math.abs(n) >= 1e12) return hard(`${label} is too large`);
    const decimals = (t.split('.')[1] || '').replace(/0+$/, '').length;
    if (decimals > places) return soft(places ? `Use up to ${places} decimal places` : "This currency doesn't use decimals");
    return null;
  }

  function date(v, incomplete) {
    if (incomplete) return hard('Enter the full date: day, month and year');
    if (!has(v)) return null;
    const m = /^(\d{4})-\d{2}-\d{2}$/.exec(v);
    return m && +m[1] >= 2000 && +m[1] <= 2100 ? null : hard('Check the year. It should be between 2000 and 2100');
  }

  /* ---------- The whole invoice, in the order of the form ----------
     ctx: totals, region, doc (labels for this document type), clash (number already used),
     money(n), incomplete(key) (a date that is only partly filled in). */
  function check(inv, ctx) {
    const out = [];
    const T = ctx.totals;
    const add = (key, label, r) => { if (r) out.push(Object.assign({ key, label }, typeof r === 'string' ? soft(r) : r)); };
    const when = (v, rule) => (has(v) ? rule(v) : '');
    const indian = ctx.region === 'IN' || inv.currency === 'INR';
    const taxLabel = inv.business.taxLabel.trim() || 'tax ID';
    const gst = indian && /^gst/i.test(taxLabel);

    const b = inv.business;
    add('business.name', 'Business name', has(b.name) ? name(b.name) : 'Enter your business name');
    add('business.email', 'Your email', when(b.email, (v) => email(v) && hard(email(v))));
    add('business.phone', 'Your phone', when(b.phone, (v) => phone(v, indian)));
    add('business.website', 'Your website', when(b.website, website));
    add('business.taxId', `Your ${taxLabel}`, has(b.taxId) ? taxId(b.taxId, taxLabel, indian) : inv.docType === 'tax' && `A tax invoice needs your ${taxLabel}`);

    const c = inv.client;
    add('client.name', 'Client name', has(c.name) ? name(c.name) : "Enter the client's name");
    add('client.email', 'Client email', when(c.email, (v) => email(v) && hard(email(v))));
    add('client.phone', 'Client phone', when(c.phone, (v) => phone(v, indian)));
    add('client.taxId', `Client ${taxLabel}`, when(c.taxId, (v) => taxId(v, taxLabel, indian)));
    add('client.placeOfSupply', 'Place of supply', when(c.placeOfSupply, state));

    const no = String(inv.number).trim();
    let bad = '';
    if (!no) bad = `Enter the ${ctx.doc.number.replace(' no.', ' number').toLowerCase()}`;
    else if (ctx.clash) bad = `${no} is already used on another document`;
    else if (!/\d/.test(no)) bad = 'Include a number, like INV-0001';
    else if (gst && (inv.docType === 'tax' || has(b.taxId)) && (inv.docType === 'tax' || inv.docType === 'invoice')) {
      if (no.length > 16) bad = `GST invoice numbers can have up to 16 characters. This has ${no.length}`;
      else if (/[^A-Za-z0-9/-]/.test(no)) bad = 'GST invoice numbers use only letters, numbers, - and /';
    }
    add('number', ctx.doc.number, bad);

    const issue = date(inv.issueDate, ctx.incomplete('issueDate'));
    add('issueDate', 'Issue date', issue || (!has(inv.issueDate) && 'Enter the issue date'));
    const due = date(inv.dueDate, ctx.incomplete('dueDate'));
    const early = !issue && !due && inv.docType !== 'receipt' && has(inv.dueDate) && has(inv.issueDate) && inv.dueDate < inv.issueDate;
    add('dueDate', ctx.doc.due, due || (early && 'This is before the issue date'));

    const used = inv.items.filter((it) => has(it.description) || has(it.rate) || has(it.code));
    let itemProblems = 0;
    inv.items.forEach((it, i) => {
      const before = out.length;
      const put = (field, r) => add(`item.${it.id}.${field}`, `Item ${i + 1}`, r);
      const on = used.includes(it);
      if (on && !/[\p{L}\p{N}]/u.test(it.description)) put('description', 'Describe this item');
      if (inv.showCodes && inv.currency === 'INR') put('code', when(it.code, hsn));
      if (has(it.qty)) {
        put('qty', number(it.qty, 'Qty', { like: '1 or 2.5', min: 0, places: 3 }) || (on && !num(it.qty) && 'Qty should be more than 0'));
      } else if (on) put('qty', 'Enter a quantity');
      if (has(it.rate)) put('rate', number(it.rate, 'Rate', { like: '1500 or 99.50' }));
      else if (on) put('rate', "Enter a rate, or 0 if it's free");
      itemProblems += out.length - before;
    });
    if (!used.length) add(`item.${inv.items[0].id}.description`, 'Items', 'Add at least one item');
    else if (!itemProblems && T.items.every((it) => !it.amount)) add(`item.${used[0].id}.rate`, 'Items', 'Every item comes to zero. Check the rates');

    const places = digits(inv.currency);
    const percent = inv.discount.type === 'percent';
    add('discount.value', 'Discount', when(inv.discount.value, (v) => number(v, 'Discount', percent
      ? { like: '10', min: 0, max: 100, places: 3, over: "A discount can't be more than 100%" }
      : { min: 0, places, max: T.subtotal > 0 ? T.subtotal : Infinity, over: `The discount is more than the subtotal of ${ctx.money(T.subtotal)}` })));
    inv.taxes.forEach((t, i) => {
      const put = (field, r) => add(`tax.${t.id}.${field}`, `Tax ${i + 1}`, r);
      if (has(t.rate) && !has(t.label)) put('label', 'Name this tax, like GST or VAT');
      put('rate', has(t.rate) ? number(t.rate, 'Tax rate', { like: '18', min: 0, max: 100, places: 3, over: "A tax rate can't be more than 100%" }) : 'Enter a rate, or remove this tax');
    });
    add('shipping', 'Shipping', when(inv.shipping, (v) => number(v, 'Shipping', { min: 0, places })));
    add('paid', 'Amount paid', when(inv.paid, (v) => number(v, 'Amount paid', { min: 0, places })
      || (T.total > 0 && num(v) > T.total && `This is more than the total of ${ctx.money(T.total)}`)));
    add('signName', 'Signed by', when(inv.signName, name));
    return out;
  }

  return { check, STATES, email, phone, website, name, gstin, taxId, state, hsn, number, date };
})();
