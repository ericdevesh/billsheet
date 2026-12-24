# Billsheet: invoice generator

A free, no-sign-up invoice generator for freelancers and small businesses. It runs entirely in the browser:
nothing is uploaded, and invoices are saved in the browser's local storage.

## What it does

- Fill in your business, client, items, taxes, discount, shipping and payment details
- Add your logo (PNG, JPG, SVG, WebP) and an optional signature image
- Choose from 5 templates (Classic, Modern, Minimal, Bold, Carbon copy), an accent color and a font
- Create invoices, tax invoices, proforma invoices, quotes, estimates and receipts
- Stamp an invoice as Paid, Unpaid, Overdue or Draft
- Download a PDF (A4 or US Letter) or print it
- Keep a list of saved invoices: open, duplicate or delete them. New invoices reuse your business details and
  continue your numbering (INV-0001, INV-0002, ...)
- Currency, paper size and tax labels default to the visitor's region (for example INR, A4 and GSTIN in India)

## Run it

It's a static site with no build step. Either open `index.html` directly in a browser, or serve the folder:

```
python -m http.server 8080
```

then visit http://localhost:8080.

An internet connection is needed for the Google Fonts and for the two PDF libraries
(html2canvas and jsPDF, loaded from the jsDelivr CDN). Without them, Print still works:
choose "Save as PDF" in the print dialog.

## Publish it

Upload the folder as-is to any static host: Netlify (drag and drop the folder), Vercel, GitHub Pages,
Cloudflare Pages, or regular shared hosting.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure: top bar, editor, preview, saved-invoices drawer |
| `css/app.css` | Look of the website itself |
| `css/invoice.css` | The 5 invoice templates |
| `js/templates.js` | Builds the invoice HTML for each template |
| `js/app.js` | Editor, totals, saving, logo upload, PDF download and print |

## Customize

- **Site name:** replace "Billsheet" in `index.html` (title and top bar) and `APP_NAME` in `js/app.js`.
- **Brand colors:** edit the variables at the top of `css/app.css`.
- **Accent swatches:** edit `SWATCHES` in `js/app.js`.
- **Add a template:** add a function to `js/templates.js`, register it in `TEMPLATES` and `LIST`,
  and add its styles under a `.t-yourname` block in `css/invoice.css`.
