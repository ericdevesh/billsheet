# Billsheet: invoice generator

A free, no-sign-up invoice generator for freelancers and small businesses. It runs entirely in the browser:
nothing is uploaded, and invoices are saved in the browser's local storage.

## What it does

**Make invoices**

- Create invoices, tax invoices, proforma invoices, quotes, estimates and receipts
- Fill in your business, client, items, taxes, discount, shipping and payment details
- Add your logo (PNG, JPG, SVG, WebP) and an optional signature image
- Choose from 5 templates (Classic, Modern, Minimal, Bold, Carbon copy), an accent color and a font
- Pick a client you've billed before and their details fill in
- For India: HSN/SAC codes, a one-click split of GST into CGST and SGST, place of supply, and the total in words
- Try it with sample details, or read how it works on the intro page (`intro.html`)
- Currency, paper size and tax labels default to the visitor's region (for example INR, A4 and GSTIN in India)

**Catch mistakes**

- Each field says what's wrong with it as you leave it: emails, phone numbers, web addresses, GSTINs (including the
  check digit), HSN/SAC codes, states, dates, quantities, rates, discounts and taxes
- A PDF, print or share waits until values it can't use, such as letters in a price, are fixed

**Send them**

- Download a PDF (A4 or US Letter) with selectable text and working links, or print it
- Share the PDF straight to WhatsApp, email and other apps, on devices with a share menu
- Before sending, Billsheet points out missing details, a repeated invoice number or dates that don't add up

**Keep track**

- See what you're owed and what's overdue, and filter by unpaid, overdue, paid, drafts or quotes
- Mark an invoice paid, turn a quote into an invoice, duplicate, or delete (with undo)
- Invoices, quotes and receipts each continue their own numbering (INV-0002, QUO-0002, ...)
- Back up everything to a file, restore it on another device, or export a spreadsheet (CSV)
- Install it as an app on a phone or computer; it opens without a connection after the first visit

## Good to know

- Invoices live only in the browser they were made in. They don't sync between devices, and clearing browser
  data deletes them. Use **My invoices → Back up** regularly.
- Copied text shows the rupee sign as "Rs.", and text in scripts such as Hindi appears correctly in the PDF but
  can't be selected, because the PDF's built-in font has no letters for it.
- Billsheet helps you lay out a GST invoice, but it doesn't check that an invoice meets tax rules. Ask your
  accountant if you're unsure.

## Run it

It's a static site with no build step. Either open `index.html` directly in a browser, or serve the folder:

```
python -m http.server 8080
```

then visit http://localhost:8080. The invoice maker is the home page; the intro page is at
http://localhost:8080/intro.html.

The first visit needs an internet connection for the Google Fonts and the two PDF libraries (html2canvas and
jsPDF, loaded from the jsDelivr CDN). On an `https://` site they're then kept for offline use.

The intro page also loads GSAP from jsDelivr, for the sheet that fills in as you scroll. If GSAP can't load, or the
visitor has asked for reduced motion, the page shows the finished sheet instead.

## Publish it

Upload the folder as-is to any static host: Netlify (drag and drop the folder), Vercel, GitHub Pages,
Cloudflare Pages, or regular shared hosting.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure: top bar, editor, preview, saved-invoices drawer |
| `intro.html` | Intro page: how it works, the five designs, common questions |
| `css/app.css` | Look of the website itself |
| `css/intro.css`, `js/intro.js` | Layout and scroll motion of the intro page |
| `css/invoice.css` | The 5 invoice templates |
| `js/core.js` | Totals, rounding, numbering and amounts in words |
| `js/rules.js` | What each field accepts, and the message shown when it's wrong |
| `js/templates.js` | Builds the invoice HTML for each template |
| `js/pdf.js` | Turns that HTML into a PDF: page breaks, text layer, links |
| `js/app.js` | Editor, saving, invoice list, backup, sharing and print |
| `img/` | Pictures of the five templates, taken from the app's own print output |
| `sw.js` | Keeps a copy of the app for offline use |
| `manifest.webmanifest`, `icons/` | Name and icons for the installed app |

## Customize

- **Site name:** replace "Billsheet" in `index.html` (title and top bar), `manifest.webmanifest`, and `APP_NAME`
  in `js/app.js`.
- **Brand colors:** edit the variables at the top of `css/app.css`. The intro page uses the same ones.
- **Real customers:** `intro.html` has comments marked `Gap:` where a customer count, a quote, a contact email and
  a privacy page can go once you have them.
- **Accent swatches:** edit `SWATCHES` in `js/app.js`.
- **Add a template:** add a function to `js/templates.js`, register it in `TEMPLATES` and `LIST`,
  and add its styles under a `.t-yourname` block in `css/invoice.css`.
- **Update a PDF library:** change its address and `integrity` value in `index.html`, change the same address in
  `sw.js`, and raise the number in `CACHE` there.
