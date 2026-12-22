# Anbu's Arivu — Living Features Summary

*Last Updated: 2026-12-22*  
This document tracks every production capability built into **Anbu's Arivu** for Meat N Eat Tirupur. Update this file whenever new features or integrations are added.

---

## 1. Core Platform & Security
- **Google Sign-In & Workspace OAuth:** Browser-memory OAuth tokens (`gmail.readonly`, `spreadsheets`, `drive.metadata.readonly`) paired with Firebase Authentication (`signInWithPopup`).
- **Owner-Isolated Cloud Firestore (`ai-studio-bd605333-8175-43e6-8005-3872a161a224`):** Stores outlet settings, normalized sales batches, Swiggy/Zomato commission audits, weekly Saturday indent plans, weekly Franchise Purchase Orders, Food Cost catalogs, and persistent conversation history under strict `firestore.rules`.

## 2. Live Data Connectors
- **Petpooja POS (`billing.petpooja.com`) Connectors:**
  - Real-time webhook receiver (`POST /api/webhooks/petpooja`) buffering live bills for one-click commit to Firestore.
  - Partner Reporting API connector (`POST /api/petpooja/partner-pull`) for outlets with Petpooja Partner credentials.
  - Scheduled Petpooja Day-End report extraction via Gmail.
- **6-Month Sales Excel / CSV Ingestion (`POST /api/ingest/excel`):** Parses Petpooja/aggregator spreadsheets to normalize channel splits (Dine-In, Swiggy, Zomato, Takeaway) and top item velocities.
- **Weekly Franchise Purchase Order Ingestion:**
  - Direct file upload (`POST /api/ingest/purchase-order`) supporting Excel, CSV, PDF, and PO photos.
  - Gmail PO & attachment scanner (`POST /api/workspace/gmail-po-scan`) inspecting both email bodies and attached `.xlsx`/`.csv`/`.pdf` POs.
- **Gmail Aggregator Statement Scanner (`POST /api/workspace/gmail-scan`):** Audits Swiggy and Zomato settlement emails for commission, GST, discounts/ads, and net payouts.
- **Google Drive & Google Sheets Sync:** Discovers user spreadsheets, inspects dynamic tab names, reads rows into normalized sales/stock metrics, and supports confirmation-gated Saturday indent writes (`POST /api/workspace/sheets/write-indent`).

## 3. Food Cost Tab & Google Sheets Sync *(Added 2026-12-14)*
- **Dedicated `Food Cost` Tab (`src/components/FoodCostView.tsx`):**
  - Parses uploaded Food Cost & Stock Items workbooks (`POST /api/ingest/food-cost` supporting `.xlsx`, `.xls`, `.csv`, plus multi-tab menu + stock rate cross-referencing) OR imports any existing Google Sheet tab from Drive (`POST /api/workspace/sheets/read-food-cost`).
  - Displays KPI summaries (Catalog Menu & Stock Items, Average Food Cost %, Highest Food-Cost Item, Delivery Margin Alerts <25% net) and a searchable, category-filtered, sortable item table with **Selling Price (₹)**, **Food Cost (₹)**, **Food Cost %**, **Dine-In Margin (₹)**, **Est. Swiggy/Zomato Net Margin @28% (₹)**, and **Unit / Stock Rate**.
  - Supports **Syncing / Creating a Food Cost Google Sheet** (`POST /api/workspace/sheets/write-food-cost`) to create a new master spreadsheet or update a selected Sheet tab after explicit user confirmation, and persists catalogs in Firestore (`foodCostCatalogs`).
  - Integrated into Arivu's AI tools (`analyze_food_cost`) so Anbu can jump straight to the Agent tab to analyze high food-cost items and optimize pricing.

## 4. Owner's Dashboard & Month-Wise Leakage Ledger *(Added & Upgraded 2026-12-14)*
- **Dedicated `Owner's Report` Tab (`src/components/OwnerDashboardView.tsx`):**
  - **Month-First Manual Ledger:** Select any month (`YYYY-MM`) at the top to record every store inflow and rupee spent manually, persist to Firestore (`monthlyReports`), and export a 5-sheet `.xlsx` workbook for leakage analysis.
  - **Gross Billed vs. Actual Income Received:** Compares **Total POS Sales, Dine-In, Swiggy Gross, Zomato Gross, and Delivery Sales** against **Swiggy/Zomato Bank Credits, UPI & Card Credits, and Counter Cash Received** (plus daily petty-cash payout and EOD drawer variance `+/-` reference fields).
  - **Store Running Costs (Apart From Food):** Tracks **Store Rent**, **Bi-Monthly Current Bill**, and **Internet & Mobile Bill** with individual **Paid Dates**, plus itemized **Commercial Gas Purchases** (`+ Add Gas Buy`) that auto-default Paid Date to Bought Date and compute **Days Lasted** between buys.
  - **Food Cost Itemized Logs:** Tracks **Weekly Franchise Indents** (`Week`, `Date`, `Bill #`, `Amount`), **RK Agency** local frozen buys (`Date`, `Bill #`, `Item`, `Amount`), and itemized **Lettuce**, **Buns & Bread**, and **Cooking Oil** purchases (`Buy Date` -> auto-defaulting `Paid Date`, `Qty`, `Bill #`, `Amount`).
  - **Employee Salaries & Nested Advances:** Tracks per-employee `Paid Date`, `Base Salary`, `Leaves`, `Overtime Info`, manual `Calculated Salary`, `Benefits/Allowances`, `Incentives`, nested `+ Add Advance` entries (`Paid Date`, `Amount`, `Note`), and computed `Net Payable`.
  - **Store Expenses, Marketing & Miscellaneous:** Includes custom `Others` label input for Store Expenses, Marketing Cost entries, and **Miscellaneous Expenses** (`Date`, `Bill #`, `Topic`, `Description / Reason`, `Amount`) with live Topic breakdown.
  - **5-Sheet Excel Export & AI Tool (`analyze_monthly_owner_report`):** Downloads `Summary P&L & Cash`, `Running Costs & Gas Log`, `Food Cost Itemized`, `Salaries & Advances`, and `Expenses, Mkt & Misc`, and powers deep AI leakage audits.

## 4B. Stock Reconciliation & Kitchen Wastage Intelligence *(Added 2026-12-22)*
- **Dedicated `Stock & Wastage` Tab (`src/components/StockWastageView.tsx` & `docs/STOCK_AND_WASTAGE_INTELLIGENCE.md`):**
  - **Cross-Tab Integration with Owner's Report:** Automatically pulls **Buns & Bread, Lettuce, Cooking Oil, Commercial Gas, and RK Agency** purchase dates & costs from the Owner's Report, and lets Anbu enter & save **Boxes / Packs × Pieces per Box** directly on each purchase.
  - **Pack-to-Piece Conversion Engine:** Parses franchise PO formats (both **Puvi Foodz KR** & **Tax Invoice** layouts, via Excel/PDF upload or pasted text at `POST /api/ingest/purchase-order`) and converts `1bag/10pkt/120pcs`, `1pkt/16pcs`, `1pkt/1kg/55pcs`, `1bag/10pkt/5kgs` into exact **Total Pieces / Kgs** (e.g., Thigh Fillets, Burger Patties, Drumsticks, Strips, Wings, Nuggets).
  - **Petpooja Closing Stock Balance Snapshots & Menu Recipe BOMs:** Ingests weekly **Stock Balance** Excels/CSVs or pasted Petpooja tables (`POST /api/ingest/stock-balance`) plus **Menu + Recipe BOM** sheets (`POST /api/ingest/menu-recipes`, handling `1 Thigh Fillet + 25g Maida...`), flagging negative balances (`-7 PCS Nuggets`) and zero-stock menu risks.
  - **Three-Way Variance & Leakage Audit:** Reconciles `Opening + Purchased (PO + RK + Fresh + Notes) - Closing = Actual Used` vs `Sales × Menu BOM = Theoretical Used`, spotlighting **Buns Bought vs Burgers Sold**, **Thigh Fillets & Chicken Pieces Audit**, **Rupee Wastage Ranked**, **Negative Stock Alerts**, and 5-sheet `.xlsx` export.

## 5. Marketing ROI Dashboard & QSR Playbook *(Added 2026-12-14)*
- **Dedicated `Marketing` Tab (`src/components/MarketingDashboardView.tsx`):**
  - **Unified Marketing Spend Ledger:** Combines tracked campaigns (`marketingCampaigns` in Firestore), monthly marketing line items entered in the Owner's Report, and Swiggy/Zomato `discountsAndAds` burn detected in Gmail/Excel settlement audits.
  - **True Contribution-Margin ROI Tracking:** Computes both **Gross ROAS (`x`)** and **True Net Profit ROI (%)** after subtracting each campaign's Food Cost % (seeded from `Food Cost` catalogs) and Aggregator Commission %, plus **Cost Per Order (CPO)** and **Break-Even Orders Needed**.
  - **What-If Budget & Repeat-LTV Simulator:** Compares expected Month-1 Profit and 3-Month Repeat-Customer ROI across **Instagram 3–5 km Geo-Fenced Reels**, **Swiggy/Zomato Boost**, **Hyper-Local Posters & QR Coupon Drops**, and **WhatsApp / Direct Counter QR**.
  - **Reddit & India QSR Operator Playbook:** Actionable field tactics (3-mile rule, trackable Petpooja hooks, factory-shift "people magnet" drops, owned WhatsApp list vs aggregator tax) with one-click prompts sent to Arivu (`analyze_marketing_roi`) and Excel (`.xlsx`) export.

## 6. Tirupur Geo & Competitor Intelligence
- **Live Google Maps Radar (`TirupurMapModal.tsx`):** Uses Places API (New) (`Place.searchByText`) to map Tirupur Meat N Eat outlets, Tirupur KFC branches, and nearby local QSRs with ratings, review counts, and Google Maps links.

## 7. Anbu's Arivu Conversational Agent
- **Gemini 4 Hydrogen (`POST /api/arivu/chat`):** Combines Google Search grounding with deterministic server-side tools (`analyze_sales_and_channels`, `audit_aggregator_commissions`, `calculate_saturday_indent`, `analyze_tirupur_competitors`, `draft_indent_sheet_payload`, `analyze_purchase_orders`, `analyze_food_cost`, `analyze_monthly_owner_report`, `analyze_marketing_roi`, `analyze_stock_and_wastage`) to deliver actionable answers and draft Saturday indent sheets directly from real synced store data.

