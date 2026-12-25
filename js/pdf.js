/* Turns the invoice markup into a PDF.
   Each page is drawn as an image, so it matches the preview, with an invisible
   text layer on top so people can select, search and copy (for example an
   account number) and click links. */
window.InvoicePdf = (function () {
  'use strict';

  const TOP = 48, BOTTOM = 56, SCALE = 2.5, MAX_SHRINK = 1.15;
  const available = () => !!(window.html2canvas && window.jspdf && window.jspdf.jsPDF);

  async function waitAssets(root) {
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* ignore */ } }
    await Promise.all(Array.from(root.querySelectorAll('img')).map((im) => (im.complete && im.naturalWidth
      ? (im.decode ? im.decode().catch(() => {}) : null)
      : new Promise((res) => { im.onload = im.onerror = res; }))));
  }

  /* ---------- Text layer ---------- */
  // The built-in PDF font only covers Western characters, so spell out the common extras.
  const SWAPS = { '\u20b9': 'Rs.', '\u2212': '-', '\u2013': '-', '\u2014': '-', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2026': '...', '\u2022': '-', '\u00a0': ' ', '\u202f': ' ', '\u20ac': 'EUR ', '\u200b': '' };
  const plain = (s) => s.replace(/[\u20b9\u2212\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u2022\u00a0\u202f\u20ac\u200b]/g, (c) => SWAPS[c]);

  function linkFor(word) {
    const w = word.replace(/^[(<]+/, '').replace(/[)>.,;:!]+$/, '');
    if (/^https?:\/\/[^\s/]+\S*$/i.test(w)) return w;
    if (/^www\.[^\s.]+\.\S+$/i.test(w)) return `https://${w}`;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(w)) return `mailto:${w}`;
    return '';
  }

  /* Positions of every line of text, relative to the top left of the invoice. */
  function readText(el) {
    const box = el.getBoundingClientRect();
    const runs = [], links = [], lines = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.data.trim() || node.parentElement.closest('.stamp')) continue;
      const size = parseFloat(getComputedStyle(node.parentElement).fontSize) || 12;
      const words = /\S+/g;
      let run = null, m;
      while ((m = words.exec(node.data))) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0)
          .map((r) => ({ left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top }));
        if (!rects.length) continue;
        lines.push(...rects);
        const url = linkFor(m[0]);
        if (url) rects.forEach((r) => links.push(Object.assign({ url }, r)));
        const r = rects[0];
        if (run && Math.abs(run.top - r.top) < 2) { run.text += ` ${m[0]}`; run.right = r.right; }
        else { run = { text: m[0], left: r.left, right: r.right, top: r.top, bottom: r.bottom, size }; runs.push(run); }
      }
    }
    return { runs, links, lines };
  }

  /* Height the invoice really needs. Trailing padding alone should not add a page. */
  function contentHeight(el, lines) {
    const top = el.getBoundingClientRect().top;
    const used = Math.max(0, ...lines.map((l) => l.bottom),
      ...Array.from(el.querySelectorAll('img, .brk, .cb-frame')).map((n) => n.getBoundingClientRect().bottom - top));
    return Math.min(el.offsetHeight, Math.ceil(used) + 24);
  }

  /* An invoice slightly too tall for one page is laid out on a slightly larger
     sheet and scaled down, so a signature never ends up alone on page 2. */
  function fitOnePage(el, paper, text) {
    const f = contentHeight(el, text.lines) / paper.h;
    if (f <= 1 || f > MAX_SHRINK) return { paper, text };
    const larger = Object.assign({}, paper, { w: Math.round(paper.w * f), h: Math.round(paper.h * f) });
    el.style.width = `${larger.w}px`;
    el.style.minHeight = `${larger.h}px`;
    return { paper: larger, text: readText(el) };
  }

  /* ---------- Page breaks ----------
     Cut between rows or blocks. If one block is taller than a page, cut
     between two lines of text instead of through one. */
  function planPages(el, paper, lines) {
    const top = el.getBoundingClientRect().top;
    const box = (n) => { const r = n.getBoundingClientRect(); return { top: r.top - top, bottom: r.bottom - top }; };
    const total = contentHeight(el, lines);
    if (total <= paper.h + 1) return { slices: [{ from: 0, to: Math.min(el.offsetHeight, paper.h), offset: 0, head: false }] };

    const blocks = Array.from(el.querySelectorAll('.brk')).map(box);
    const cuts = blocks.map((b) => b.bottom)
      .filter((c) => c > 0 && !blocks.some((o) => o.top < c - 1 && o.bottom > c + 1))
      .sort((a, b) => a - b);
    const table = box(el.querySelector('table.items'));
    const thead = box(el.querySelector('table.items thead'));
    const headH = Math.ceil(thead.bottom - thead.top);

    const slices = [];
    let from = 0;
    while (slices.length < 100) {
      const head = from > 0 && from >= thead.bottom - 1 && from < table.bottom - 2;
      const offset = from ? TOP + (head ? headH : 0) : 0;
      if (total - from <= paper.h - offset) { slices.push({ from, to: total, offset, head }); break; }
      const limit = from + paper.h - offset - BOTTOM;
      let cut = 0;
      cuts.forEach((c) => { if (c > from + 80 && c <= limit) cut = c; });
      if (!cut) {
        cut = limit;
        for (let hit; (hit = lines.find((l) => l.top < cut - 0.5 && l.bottom > cut + 0.5));) cut = hit.top;
        if (cut <= from + 80) cut = limit;
      }
      cut = Math.round(cut);
      slices.push({ from, to: cut, offset, head });
      from = cut;
    }
    return { slices, headTop: thead.top, headH };
  }

  /* ---------- Build ---------- */
  async function build({ html, paper: sheet, title, author, creator }) {
    const host = document.createElement('div');
    host.className = 'export-host';
    host.setAttribute('aria-hidden', 'true');
    try {
      host.innerHTML = html;
      document.body.appendChild(host);
      const el = host.firstElementChild;
      await waitAssets(el);
      const { paper, text: { runs, links, lines } } = fitOnePage(el, sheet, readText(el));
      const scale = (SCALE * sheet.w) / paper.w;
      const { slices, headTop, headH } = planPages(el, paper, lines);
      const shot = (y, height) => window.html2canvas(el, {
        scale, backgroundColor: '#ffffff', useCORS: true, logging: false, x: 0, y, width: paper.w, height,
        ignoreElements: (n) => n.parentElement === document.body && n !== host, // skip copying the rest of the app
      });

      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: [paper.mmW, paper.mmH], orientation: 'portrait', compress: true });
      pdf.setFont('helvetica', 'normal');
      const mm = paper.mmW / paper.w;
      const headShot = slices.some((s) => s.head) ? await shot(headTop, headH) : null;

      for (let i = 0; i < slices.length; i++) {
        const s = slices[i];
        if (i) pdf.addPage([paper.mmW, paper.mmH], 'portrait');
        const part = await shot(s.from, s.to - s.from);
        const page = document.createElement('canvas');
        page.width = Math.round(paper.w * scale);
        page.height = Math.round(paper.h * scale);
        const g = page.getContext('2d');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, page.width, page.height);
        if (s.head) g.drawImage(headShot, 0, Math.round(TOP * scale));
        g.drawImage(part, 0, Math.round(s.offset * scale));
        if (slices.length > 1) {
          g.fillStyle = '#6f7484';
          g.font = `${Math.round(10 * scale)}px "Hanken Grotesk", system-ui, sans-serif`;
          g.textAlign = 'right';
          g.fillText(`Page ${i + 1} of ${slices.length}`, page.width - 48 * scale, page.height - 24 * scale);
        }
        pdf.addImage(page.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, paper.mmW, paper.mmH, undefined, 'FAST');
        page.width = part.width = 0; // free the memory now; phones run out quickly

        const on = (r) => { const mid = (r.top + r.bottom) / 2; return mid >= s.from && mid < s.to; };
        const y = (v) => (v - s.from + s.offset) * mm;
        runs.filter(on).forEach((r) => {
          const text = plain(r.text);
          if (/[^\x20-\xff]/.test(text)) return; // a script the built-in font can't encode
          pdf.setFontSize(r.size * 0.75);
          const natural = pdf.getTextWidth(text);
          if (!natural) return;
          pdf.text(text, r.left * mm, y(r.bottom - (r.bottom - r.top) * 0.25), {
            renderingMode: 'invisible', horizontalScale: ((r.right - r.left) * mm) / natural,
          });
        });
        links.filter(on).forEach((l) => pdf.link(l.left * mm, y(l.top), (l.right - l.left) * mm, (l.bottom - l.top) * mm, { url: l.url }));
      }

      pdf.setProperties({ title, author: author || '', creator });
      return { blob: pdf.output('blob'), pages: slices.length };
    } finally {
      host.remove();
    }
  }

  return { available, waitAssets, build };
})();
