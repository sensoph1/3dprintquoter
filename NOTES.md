# TODO

## Pending Ideas for enhancements

### Pricing & Marketplace Fees
- [x] Marketplace fees & shipping support (Etsy, eBay, Shopify, custom channels)
  - Configurable sales channel fee presets in Settings (Etsy, eBay, Shopify, Square/In-Person, Custom) + default estimated shipping cost
  - Shipping & packaging costs per job/listing with buyer-paid vs. "Free Shipping" toggle
  - Calculator & Pricing Engine integration: Online Price Box with fee breakdown, net profit comparison, and back-calculated listing price
  - Sales tracking & Dashboard integration: channel, marketplace fees, `shippingCharged`, actual `shippingCost`, and net payout analytics

### Organization & Suite Structure
- [ ] Category, Collection/Series & Suite Reorganization *(partially complete)*
  - **Product Categories vs. Collections/Series:**
    - [ ] Shift default retail categories toward product types (`Articulated / Flexi`, `Fidgets`, `Desk & Tech`, `Home & Planters`, `Keychains`, `Gaming`, `Seasonal`, `Custom`) to pair cleanly with per-category low-stock thresholds
    - [ ] Add optional `collection` / `series` field on Inventory items (and Estimates) for designer lineups (e.g. `Skelly Dinos`, `Crystal Dragons`) with a `Group by: Category | Collection` view/filter in Inventory
  - **Separate Physical Stock from Financial Expenses:**
    - [x] Dedicated tabs under Inventory & Costs (`Products` | `Filaments` | `Supplies` | `Expenses`) + top-level `Print Queue` nav item
  - **Shipping & Sales Analytics:**
    - [x] Separate shipping fields on Sales (`shippingCharged`, `shippingCost`, channel & fees) + Dashboard payout analytics
    - [ ] Roll up Dashboard "Profit by Category" from actual Sales linked to Inventory items (in addition to Estimates)

### Events & Sales
- [x] Sales tracker — dedicated Sales tab, separate from Estimates
  - Log Sale form with inventory item search, auto-fill price, qty, payment method
  - Square imports land in Sales tab (not Estimates)
  - Auto-link Square sales to events by matching date
  - Inventory auto-decrement on sale (manual or Square sync)
  - Square badge on imported sales, expandable rows with details
  - Summary stats: total revenue, sales count, items sold today

- [x] Low stock alerts — per-item thresholds with visual warnings
  - Color-coded rows: red for out-of-stock, amber for low stock
  - Alert banner at top of Inventory listing all low/out-of-stock items
  - Editable "Low At" threshold per printed part (default 3)
  - Red badge count on Inventory tab in nav (desktop + mobile)
  - Consumables already had threshold support, now consistent across both

### Business Insights
- [x] Dashboard/analytics - Total revenue, best sellers, profit margins over time
  - Dashboard tab with recharts
  - Cards: Total Revenue, Total Profit, Avg Margin, Items Sold
  - Charts: Revenue over time (line), Top sellers (bar), Profit by category (pie)
  - Data from library.sales + history (sold estimates)

- [ ] Print failure tracking in Pricing *(partially complete — Print Log now tracks failures)*
  - [x] Print Log tracks individual failed prints with optional failure reasons, per-printer success rates, and optional wasted grams/cost
  - [ ] Add `failureRate %` field to printers in Settings and optionally factor `baseCost * (1 + failureRate)` into Calculator quotes

- [ ] Time tracking calibration *(partially complete — Print Log records actual hours)*
  - [x] Records actual elapsed hours on completed/failed prints and supports inline duration/start/remaining-time sync
  - [ ] Compare estimated vs actual accuracy % per printer and suggest calibration ("Your estimates are 12% low on average")
  - [ ] Optional local LAN bridge for automatic Bambu progress sync & 1-click `.gcode.3mf` dispatch

### Workflow
- [x] Bulk event import - Mass add events quickly
  - Simple form: just title + date (minimal required fields)
  - Options: paste list (one per line), CSV upload, or multi-row form
  - Fill in details (location, booth fee, etc.) later as needed
  - Good for importing a season's worth of craft fairs at once

- [ ] Calendar integration - Export events to external calendars
  - Easy: .ics file download buttons (works with Google, Apple, Outlook)
  - Medium: Google Calendar API (OAuth, two-way sync)
  - Hard: Apple Calendar via CalDAV
  - Recommended: Start with .ics downloads for universal compatibility

- [x] Print queue & `.3mf` Print Scheduler — dedicated top-level Print Queue tab
  - 3-step workflow: Add to **To Be Printed** backlog (with duration sorting) → Assign to a Printer Queue (Slot #1 + Waiting Queue) → Start Slot #1
  - Drop `.3mf` / `.gcode.3mf` / `.stl` / `.gcode` directly onto queue (splits multi-plate files) + **Add to Print Queue** button in Calculator
  - **Timeline (Gantt)** view (24h / 3-Day / 7-Day, live Now line, swap-window shading, Event deadline markers) & **Week Calendar** view
  - Inline **Edit Time / Duration** (Total Duration `Xh Ym`, Actual Start Time, Sync Time Left from Bambu Handy, Quick Nudge)
  - **Print Log** view with per-printer odometer/success rate, optional failure reasons, opt-in filament waste tracking, and CSV export
  - Bridge-ready `.gcode.3mf` linking (`Link .gcode.3mf`, `plateGcodePath`, optional Local Sliced Files Folder) for future LAN bridge

- [ ] Reorder suggestions - "Low on Phone Stands, event in 2 weeks"
  - Analyze: upcoming events + current inventory + historical sales
  - Suggest: "You sold 5 Phone Stands at last craft fair, you have 2 in stock"
  - Show on Dashboard or Events tab
  - Factor in print time: "Need to start printing by [date] to have ready"
  - Requires sales history per event per item

- [ ] Label/tag generator - Print price tags with QR codes
  - Select items from inventory
  - Generate printable labels: name, price, QR code (links to product info?)
  - Configurable: size (small/medium/large), info shown
  - QR could link to: product page, reorder form, or just encode price
  - Export as PDF for printing
  - Library: qrcode.react for QR, jspdf or react-to-print for PDF

### Customer Features
- [ ] Customer database - Track repeat customers, custom orders
  - New Customers tab or section
  - Fields: name, email, phone, address, notes, tags
  - Link customers to orders/sales
  - View customer history: past orders, total spent, favorite items
  - Search/filter customers
  - Supabase table: `customers` with user_id foreign key

### Export/Integration
- [x] Square POS integration - Automatic sales data sync
  - OAuth2 flow with production Square
  - Sync Square catalog with app inventory
  - Pull transaction/sales history with configurable date range (30/60/90/180 days or 1 year)
  - Auto-link sales to events, decrement inventory
  - Full re-sync option, manual event linking
  - Square badge on imported sales

- [ ] CSV export - For taxes/accounting
  - Export buttons in relevant tabs
  - Quote History → CSV (date, item, qty, price, cost, profit)
  - Sales → CSV (for tax reporting)
  - Inventory → CSV (current stock, values)
  - Events → CSV (event, revenue, costs, profit)
  - Date range filter for exports
  - Library: papaparse or native Blob/download

- [ ] PDF invoices - Generate professional quotes
  - From Quote History or Calculator, click "Generate Invoice"
  - Template: Studio name/logo, customer info, line items, totals
  - Customizable: add terms, notes, payment info
  - Download as PDF or share link
  - Library: jspdf, react-pdf, or html2pdf
  - Store generated invoices? Or generate on-demand

### Supabase + Square Setup — COMPLETE

**All phases tested and working:**
- [x] Cloud data sync — `user_data` table with JSONB library/history, verified cross-session
- [x] Square OAuth — full flow: connect → authorize → callback → tokens stored
- [x] Square sync sales (pull) — imports to Sales tab, auto-links to events by date
- [x] Square push inventory — pushes items with prices, inventory tracking enabled, stock counts synced
- [x] Quote requests — public form submits, shows in Requests tab
- [x] Auth gate re-enabled, TEST_USER_ID removed, auth check restored

**Infrastructure:**
- Supabase project: `tsylcoomfgbkxvrqinnj`
- 4 edge functions deployed with `--no-verify-jwt`
- 3 migrations: `square_connections`, `quote_requests`, `user_data` (all idempotent)
- Secrets: `SQUARE_APP_ID`, `SQUARE_APP_SECRET`, `SQUARE_ENVIRONMENT=sandbox`, `APP_URL`
- Square sandbox redirect URL: `https://tsylcoomfgbkxvrqinnj.supabase.co/functions/v1/square-callback`

**Switching to Production Square (when ready):**
No code changes needed — config only:
1. `supabase secrets set SQUARE_ENVIRONMENT="production"`
2. `supabase secrets set SQUARE_APP_ID="your-production-app-id"`
3. `supabase secrets set SQUARE_APP_SECRET="your-production-secret"`
4. `supabase secrets set APP_URL="https://your-real-domain.com"`
5. Set redirect URL in Square Developer Dashboard under **Production** OAuth settings
6. Redeploy all 4 edge functions with `--no-verify-jwt`

**Still TODO (Phase 4):**
1. Customer database table
2. Webhooks for real-time Square updates
3. Daily/weekly/monthly sales summaries

### Low Priority
(empty for now)

### Maybe Later
- [ ] Quick POS mode - Simplified checkout view for events
  - Redundant if Square integration is implemented
  - Square handles payments better; just sync sales back to app

- [ ] 3D file tracker - Catalog and browse local STL/3MF files
  - Search/filter by filename, link files to inventory/estimates
  - Track metadata: size, date modified, print count
  - Not feasible as webapp due to browser filesystem restrictions
  - Would need Electron app or local companion server

## Completed

### Recent
- [x] 3MF, STL, and G-code file import with multi-plate support, brand field, color presets, and quick-add missing filaments
- [x] Inline sale editing and auto-rename for unknown Square items
- [x] Marketplace fee presets, default shipping cost, Calculator Online Price Box, and Dashboard payout analytics
- [x] 3-step Print Queue, Gantt Timeline, Week Calendar, Print Log (with optional waste tracking), and `.gcode.3mf` linking
- [x] Rebranded to 3DPrintCompanion (was PrintPrice Pro, then 3DPrintCalc)
- [x] Offline mode when Supabase is unreachable
- [x] Stripe subscription integration (monthly $6, yearly $60 Pro plans)
- [x] Multi-day events with date ranges and per-day metrics
- [x] Link estimates to quote requests
- [x] Event status pipeline (watching → applied → confirmed) with signup deadlines
- [x] Fixed Material Multiplier pricing strategy
  - Was hardcoded to multiply by 3 instead of using the multiplier field
  - Now correctly calculates: (materialCost * multiplier) / quantity
- [x] Improved Hardware Fleet section in Settings
  - Active Hardware list moved to top, shows price and lifespan in view mode
  - Add Machine form is collapsible below the list
  - Two-line add form: Machine Name + Make/Model, then Wattage/Price/Lifespan/Add
  - Removed "Online" status badge, show actual specs instead
- [x] Estimates tab (renamed from Quote History) with status workflow
  - Status flow: Draft → Quoted → Accepted → Printed → Sold → Declined
  - Only "sold" items count toward event profit calculations
  - Status badge and dropdown in table
  - Clarifies distinction between estimates and actual sales
- [x] Tightened calculator form layout
  - Project Name on own line, Category/Print Time/Quantity on same row
  - Printer/Labor/Extras on same row, pricing fields on same row
  - Removed responsive breakpoints for consistent desktop layout
- [x] Wider site layout (max-w-5xl → max-w-6xl)
- [x] Stacked +/- buttons in Inventory tab
- [x] Order requests - Shareable public form for custom quote requests
  - Shareable link: `yoursite.com?request=USER_ID`
  - Public form (no login): Name, email, phone (optional), description
  - Supabase table: `quote_requests` with RLS policies
  - Requests tab to view/manage incoming requests with status updates
  - Status flow: New → Quoted → Accepted → Completed → Declined
  - Link requests to Calculator jobs (auto-updates status to "quoted")
- [x] Events tab - Track events/venues with booth fees, other costs, and profit per event
  - Link/unlink sales from Quote History to events
  - Upcoming vs past events with automatic sorting
  - Compare view for side-by-side event metrics
  - Event badges shown in Quote History
- [x] Sample data for new users - Filaments, printers, inventory, consumables, subscriptions, and quote history pre-populated
- [x] Fix tab width inconsistency - Scrollbar gutter and standardized padding across all tabs
- [x] Consistent tab layouts - Headers outside cards, matching styles

### Core Features
- [x] Job pricing calculator with three pricing strategies (profit margin, hourly rate, material multiplier)
- [x] Multi-material support per job
- [x] Quote history with edit/recall functionality
- [x] Filament/spool inventory tracking
- [x] Finished products inventory with stock quantities
- [x] Consumables tracking (magnets, boxes, bubble wrap, etc.)
- [x] Subscriptions tracking (monthly/yearly costs)
- [x] Printer fleet management with depreciation
- [x] Project categories system
- [x] Studio settings (hourly rate, labor rate, energy costs)

### UI/UX
- [x] Mobile-friendly hamburger menu and responsive layout
- [x] Renamed Materials tab to Costs for clarity
- [x] Accordion sections for organized content
- [x] Tooltips for field explanations
- [x] Consistent header styling across all tabs

### Infrastructure
- [x] Supabase authentication (optional)
- [x] Cloud data sync when logged in
- [x] localStorage persistence for offline use
- [x] Works without account (auth bypass)
- [x] Offline mode - detects when Supabase is unreachable and offers "Continue Offline" option

---

## Technical Q&A

### How does Square catalog ID linking work?

When you push inventory items to Square, the `square-sync` edge function calls Square's Catalog API to create/update items. Square returns:
- `catalog_object.id` — the item's unique ID in Square's catalog
- `catalog_object.item_data.variations[0].id` — the variation ID (needed for inventory counts)

These are stored on your local `printedParts` items as:
- `squareCatalogId` — maps to the Square item
- `squareVariationId` — maps to the specific variation

On subsequent pushes, if these IDs exist, the function fetches the current `version` from Square (required for updates to avoid conflicts) and upserts rather than creating duplicates.

### How is profit calculated?

The app uses a sophisticated COGS (Cost of Goods Sold) calculation:

```
baseCost = materialCost + energyCost + laborCost + extraCosts + depreciationCost
```

Where:
- **materialCost**: Filament cost based on grams used × cost per gram (from spool price/weight)
- **energyCost**: Printer wattage × print hours × energy rate ($/kWh)
- **laborCost**: Print hours × labor rate ($/hr)
- **extraCosts**: Hardware, supports, other per-job costs
- **depreciationCost**: Printer price ÷ lifespan hours × print hours

Then profit is:
```
profit = salePrice - baseCost
```

For events, the app sums all linked sales' profits and subtracts event costs (booth fee, other fees).

### What's the event data retention strategy?

Currently the app keeps all event data indefinitely — there's no automatic archival or deletion. Events are sorted into "upcoming" vs "past" based on date, but past events remain accessible.

**Options to consider:**
1. **Keep everything** — storage is cheap, historical data valuable for year-over-year comparisons
2. **Archive after X months** — move to separate "archived" list, exclude from default views
3. **Export & delete** — offer CSV export before manual cleanup

For now, keeping all data is recommended since it enables trend analysis and event comparison features.
