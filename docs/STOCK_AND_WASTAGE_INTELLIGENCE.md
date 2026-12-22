# Meat N Eat Tirupur — Stock Reconciliation, Piece Conversion & Kitchen Wastage Intelligence

*Prepared for: Anbu (`meatneattirupur@gmail.com`) — Meat N Eat Tirupur (M&E - ROC - Tirupur)*  
*Last Updated: 2026-12-15*

---

## 1. Executive Purpose: Turning Raw Stock & Menu Data Into Leakage Control

In a high-volume QSR fried chicken and burger kitchen, food cost percentages on paper rarely fail because the menu prices are wrong—they fail in the **gap between what was bought and paid for** and **what was actually billed to customers**.

In Meat N Eat Tirupur, inventory arrives through **four distinct channels**:
1. **Weekly Franchise Commissary POs (`Puvi Foodz Pvt Ltd` / M&E Franchisor):** High-value frozen proteins, marinated cuts, patties, pizzas, breading maida, and sauces delivered weekly on Sunday morning against Saturday indent.
2. **RK Agency (Urgent Local Frozen Supply):** Mid-week emergency top-ups bought locally when an item runs out before Sunday delivery.
3. **Fresh Perishables & Bakery (`Owner's Report`):** **Buns & Bread** (regular & small), **Lettuce**, **Cooking Oil**, onion/tomato, and local paneer/cheese bought 2–4 times a week.
4. **Daily Cash Notes & Kitchen Petty Purchases:** Ad-hoc local buys recorded in shift notes or owner notes when shelf items run low.

Without a single reconciliation layer connecting **Purchases + Menu Recipes + POS Sales + Weekly Physical Closing Stock**, four silent profit leaks go unnoticed:
- **Unexplained Protein Shrinkage:** Missing thigh fillets, burger patties, drumsticks, or strips (high-ticket ₹30–₹45/piece items).
- **Bun & Perishable Spoilage vs. Unbilled Sales:** Buying 150 buns but only billing 120 burgers—either 30 buns spoiled, were eaten/burned, or 20 burgers were sold for cash without punching Petpooja KOTs.
- **Negative Inventory Blind Spots:** Petpooja Stock Balance showing `-7 PCS Chicken Nuggets` or `-3 PCS Chorizo Patty`, proving either a missed PO entry, an unlogged RK Agency buy, or wrong POS recipe deduction.
- **Fryer Oil & Gas Efficiency Drift:** Oil burning out prematurely due to fryer temperature abuse, dirty filtering, or breading drop loss; LPG cylinders lasting fewer days than expected.

---

## 2. The Three-Way Kitchen Reconciliation Equation

Every weekly audit in the **Stock & Wastage** tab is anchored to the industry-standard restaurant variance model:

$$\text{Actual Consumption} = \text{Opening Stock} + \text{Total Purchased (PO + RK Agency + Fresh + Notes)} - \text{Closing Physical Stock}$$

$$\text{Theoretical Usage (Menu BOM)} = \sum_{i \in \text{Menu}} \left(\text{Quantity Sold}_i \times \text{Ingredient Qty per Serving}_i\right)$$

$$\text{Wastage / Unexplained Variance} = \text{Actual Consumption} - \text{Theoretical Usage}$$

### How to Interpret Variance Sign
- **Positive Variance (`Actual Used > Theoretical Sold`):** **Leakage or Wastage.** Physical stock disappeared faster than customer bills explain. Causes:
  1. Kitchen waste (dropped fillets, burnt buns, expired lettuce/buns).
  2. Over-portioning (putting 110g chicken pops or 180g fries instead of 80g/120g spec).
  3. Staff meals or complimentary giveaways not punched as `Staff Meal / Complimentary` KOT in Petpooja.
  4. **Unbilled Counter Cash Orders** (cash pocketed without punching a POS bill).
- **Negative Variance (`Actual Used < Theoretical Sold`) or Negative Closing Stock:** **Data / Receiving Gap.** You sold more than your logged stock mathematically allows. Causes:
  1. An **RK Agency** or **fresh local purchase** was used in the kitchen but never logged into stock.
  2. A **weekly PO arrived late Saturday/Sunday** and wasn't entered before Petpooja ran its closing deduction.
  3. **Wrong SKU mapped in Petpooja BOM** (e.g., selling `Tandoori Chicken Burger` deducting `Tandoori Patty` instead of `Chicken Burger Patty`, or `Chicken Tikka Burger` deducting a missing SKU).
  4. **Vendor Short-Supply or Pack Count Error** (invoice billed 55 nuggets/pack, physical bag only contained 52).

---

## 3. Master Pack-to-Piece Conversion Reference (Puvi Foodz & Petpooja SKUs)

Franchise Purchase Orders bill in **Bags**, **Packets (`Pac`)**, **Boxes**, and **Numbers (`Nos`)**, whereas the kitchen consumes in **Pieces (`PCS`)** and **Kilograms (`kgs`)**. Never compare raw "5 Pac" vs "80 Burgers"—always normalize into **base consumption units**:

| Raw Material (Petpooja / PO Name) | Pack Spec on Label | Base Units per Purchase Unit | Effective Ex-Tax Rate (Dec 2026 PO) | Incl. 5% GST Cost per Base Unit | Primary Menu Usage |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Me - Marinated Thigh Fillet** | `1bag / 10pkt / 120pcs` | **120 pcs / Bag** (`12 pcs/pkt`) | ₹4,250 / Bag (₹35.42/pc) | **₹37.19 / fillet** | Korean Hot & Spicy Burger, ME Fried Chicken Burger, Tandoori ME Fried Burger |
| **Me - Chicken Burger Patty** | `1pkt / 16pcs` | **16 pcs / Pac** | ₹313 / Pac (₹19.56/pc) | **₹20.54 / patty** | Classic Chicken Burger, Chicken Cheese Burst Burger, Tandoori Chicken Burger |
| **Me - Smash Minced Chicken** | `1pkt / 8pcs` | **8 pcs / Pac** | ₹153.65 / Pac (₹19.21/pc) | **₹20.17 / pc** | Little Dia Chicken Burger |
| **Me - Chorizo Chicken Cheese Patty** | `1pkt / 16pcs` | **16 pcs / Pac** | ₹435 / Pac (₹27.19/pc) | **₹28.55 / patty** | Specialty / Chorizo Cheese Burger |
| **Me - Tandoori Chicken Patty** | `1pkt / 16pcs` | **16 pcs / Pac** | ₹337 / Pac (₹21.06/pc) | **₹22.12 / patty** | Tandoori Specialty Burgers |
| **Me - Db Grill Chicken Fillet** | `1pkt / 16pcs` | **16 pcs / Pac** | ₹440.70 / Pac (₹27.54/pc) | **₹28.92 / fillet** | Double / Grilled Chicken Burgers & Wraps |
| **Me - Aloo Tikki Patty** | `1pkt / 1.5kgs / 37pcs` | **37 pcs / Pac** | ₹240.40 / Pac (₹6.50/pc) | **₹6.82 / patty** | Classic Veg Burger, Kiddy Veg Burger |
| **Me - Marinated 9pcs Cut** | `1bag / 10pkt / 90pcs` | **90 pcs / Bag** (`9 pcs/pkt`) | ₹2,910 / Bag (₹32.33/pc) | **₹33.95 / piece** | Fried Chicken Buckets / 1pc–9pc Meals |
| **Me - Marinated Drumstick** | `1pkt / 10pcs` | **10 pcs / Pac** | ₹324 / Pac (₹32.40/pc) | **₹34.02 / pc** | Fried Chicken Drumsticks / Combos |
| **Me - Grillicken Drumstick** | `1pkt / 12pcs` | **12 pcs / Pac** | ₹399 / Pac (₹33.25/pc) | **₹34.91 / pc** | Grillicken Leg Pieces |
| **Me - Marinated Strips** | `1bag / 10pkt / 300pcs` | **300 pcs / Bag** (`30 pcs/pkt`) | ₹4,290 / Bag (₹14.30/pc) | **₹15.02 / strip** | Boneless Chicken Strips / Twisters / Wraps |
| **Me - Marinated Hot Wings** | `1pkt / 30pcs` | **30 pcs / Pac** | ₹362 / Pac (₹12.07/pc) | **₹12.67 / wing** | Classic Hot Wings |
| **Me - Marinated Spl Hotwings** | `1bag / 10pkts / 300pcs` | **300 pcs / Bag** | ₹2,091 / Bag (₹6.97/pc) | **₹7.32 / wing** | Special Hot Wings |
| **Me - Grillicken Hotwings** | `1pkt / 33pcs` | **33 pcs / Pac** | (Per PO/Stock) | — | Grillicken Wings |
| **Me - Marinated Lollypop** | `1pkt / 30pcs` | **30 pcs / Pac** | ₹362 / Pac (₹12.07/pc) | **₹12.67 / pc** | Chicken Lollypop |
| **Me - Chicken Nuggets** | `1pkt / 1kg / 55pcs` | **55 pcs / Pac** | ₹335 / Pac (₹6.09/pc) | **₹6.40 / nugget** | 5pc / 8pc / 12pc Nuggets |
| **Me - Boneless Chicken Pops** | `1bag / 10pkt / 5kgs` | **5.0 kgs / Bag** (`0.5 kg/pkt`) | ₹1,990 / Bag (₹398/kg) | **₹417.90 / kg** | Regular / Medium / Large Chicken Pops (weight portioned) |
| **Me - French Fries** | `1pkt / 2.5kgs` | **2.5 kgs / Pac** | ₹342.50 / Pac (₹137/kg) | **₹143.85 / kg** | Reg / Med / Large Fries & Combos |
| **Me - Breading Salami Fries** | `1pkt / 1kg` | **1.0 kg / Pac** | ₹310 / Pac | **₹325.50 / kg** | Chicken Salami Fries |
| **Me - Breading Maida** | `1bag / 5pkt / 25kgs` | **25.0 kgs / Bag** (`5 kg/pkt`) | ₹2,000 / Bag (₹80/kg) | **₹84.00 / kg** | Breading for Fried Chicken, Thigh Fillet, Strips |
| **Me - Chicken Tikka Pizza** | `1no` | **1 pc / No** | ₹115 / No | **₹120.75 / pizza** | Chicken Tikka Pizza |
| **Me - Corn And Paneer Pizza** | `1no` | **1 pc / No** | ₹132 / No | **₹138.60 / pizza** | Corn & Paneer Pizza |

### Why Unit Math Changes Profit Audits Immediately
Look at **Burger Cost Sensitivity**:
- A **Thigh Fillet** costs **₹37.19** incl. GST (nearly **2×** a Chicken Burger Patty at **₹20.54**).
- If 10 Thigh Fillets disappear in a week (spoiled thawed batch, wrong piece given, or unpunched burger), that is **₹371.90/week = ₹1,600/month** pure cash loss from just ONE ingredient!
- Compare **Non-PO Fresh Bun + Lettuce + Sauce**: Standard Burger Bun (~₹5–₹7/pc) + Lettuce (~15–20g = ~₹2–₹4) + Glaze/Cheese/Wrapper. Tracking **Boxes × Pieces/Box** on every Bun buy immediately exposes when local bakery packs arrive short (e.g., billed 60 buns, delivered 56) or spoil after 2 days.

---

## 4. Deep Operational Diagnostics Built Into the App

### Diagnostic 1: The Burger & Chicken Piece Cross-Check
In Meat N Eat Tirupur, **Burger sales drive 3 interlocking stock pools**:
1. **Buns Pool (Non-PO Fresh):**
   - `Regular Burger Buns` used by: *Korean Hot & Spicy, Paneer Makhani, Paneer Cheese Burst, Mac 'N' Cheese, Classic Veg, Chicken Cheese Burst, Chicken Tikka, Tandoori Chicken, ME Fried Chicken, Classic Chicken, Tandoori ME Fried Chicken*.
   - `Small / Kiddy Buns` used by: *Kiddy Veg Burger, Little Dia Chicken Burger*.
2. **Primary Chicken Cut Pool (Franchise PO):**
   - **Thigh Fillet (`120 pcs/bag`)** → *Korean Hot & Spicy + ME Fried Chicken + Tandoori ME Fried Chicken*
   - **Chicken Burger Patty (`16 pcs/pkt`)** → *Classic Chicken + Chicken Cheese Burst + Tandoori Chicken*
   - **Smash Minced Chicken (`8 pcs/pkt`)** → *Little Dia Chicken*
   - **Aloo Tikki Patty (`37 pcs/pkt`)** → *Classic Veg + Kiddy Veg*
3. **Fresh Garnish Pool (Owner's Report):**
   - **Lettuce (`kilos/balls/pcs`)** → ~15–20g shredded per regular burger (≈ 45–60 burgers per kg after core trimming).

**How Anbu Audits It Weekly:**
- If **Total Burgers Sold = 340** (300 Regular + 40 Small), then **Theoretical Buns Needed = 300 Regular + 40 Small**.
- If you bought **360 Regular Buns** across 3 local deliveries this week (`Owner's Report -> Buns & Bread`) and have **15 left**, Actual Used = **345 buns** → **45 buns unexplained wastage (~₹250–₹315/week)**!

### Diagnostic 2: Negative Stock & Non-PO Gap Detection
From the Petpooja Closing Stock extract Anbu provided:
- **`Me - Chicken Nuggets-(1pkt/1kg/55pcs)` = `-7 PCS`** → Indicates POS deducted more nuggets than stock entered. Action: Check whether 1 pack actually yields 50–52 pieces by weight (1 kg) instead of 55, OR whether a mid-week **RK Agency** packet was cooked without logging into Petpooja.
- **`Me - Chorizo Chicken Cheese Patty-(1pkt/16pcs)` = `-3 PCS`** → Check last week's PO receiving or missing carry-forward opening stock.
- **`Me - Chicken Tikka Fillet-(1pkt/13pcs)` = `0 Pac`, `Me - Butter Chicken Patty` = `0 Pac`** → Menu still lists `Chicken Tikka Burger` (Non-PO Stock Estimate ₹42), yet commissary stock is `0`. Confirm whether Tikka Fillet is currently sourced locally (RK Agency / Fresh) or needs to be re-ordered / marked out-of-stock on Swiggy & Zomato to avoid order cancellations & penalty fees.

### Diagnostic 3: Cooking Oil & Commercial Gas Burn Rate
- **Cooking Oil (`Owner's Report -> Oil`):** Enter **Tins / Liters** on each buy date. Benchmark fried QSR consumption is **~1.5%–2.2% of fried food revenue** (or **~12–18 Liters per ₹1,00,000 of fried menu sales**). Sudden spikes indicate high fryer idle temperatures during slow Tirupur weekday afternoons (2 PM–5 PM) or discarding oil before filtering.
- **Commercial Gas (`Owner's Report -> Gas`):** Enter **Cylinders Bought + Paid/Bought Date**. The system calculates exact **Days Lasted per Cylinder**. Typical 19kg commercial cylinder lasts **6–9 days** depending on fryer & grill hours. Dropping to 4 days indicates regulator leak, high pilot flames, or keeping oil vats at 175°C all afternoon instead of idle/standby mode.

---

## 5. Acceptable Variance Benchmarks & Weekly Monday Routine

| Stock Category | Target Monthly / Weekly Variance | Red-Flag Threshold | Root Causes to Check First |
| :--- | :---: | :---: | :--- |
| **Portioned Frozen Cuts** *(Thigh Fillet, Patties, Pizzas, Drumsticks)* | **≤ 2.0%** | **> 3.5%** | Unpunched bills, dropped/refire pieces without Waste Log, wrong POS recipe mapping, thawed batch expiry |
| **Small / Counted Snacks** *(Nuggets, Strips, Hot Wings, Lollypops)* | **≤ 3.5%** | **> 6.0%** | Vendor piece count vs 1kg pack variance (52 vs 55 pcs), extra piece given in box, unlogged RK Agency buys |
| **Weight-Portioned & Breading** *(Chicken Pops, Fries, Maida, Mayo)* | **≤ 6.0%** | **> 10.0%** | Scoop over-portioning (+15g/box adds 18% cost!), soggy breading clumping, wet frying pickup |
| **Fresh Perishables** *(Buns & Bread, Lettuce)* | **≤ 4.0%** | **> 8.0%** | Over-ordering for weekdays, poor FIFO rotation (old buns hidden behind new trays), humidity mold |
| **Cooking Oil & Commercial Gas** | Stable ₹ / ₹10k fried sales | **+20% spike vs avg** | Afternoon fryer idle burn, missing evening oil skimming/filtering, leaky valve/burner |

### Recommended Weekly 15-Minute Routine (Every Sunday / Monday Morning)
1. **Upload Weekly PO Excel / Paste Indent Text** when Sunday morning stock arrives (or sync via Gmail PO Scanner).
2. **Log Fresh Buns, Lettuce, Oil, Gas & RK Agency** in **Owner's Report** (or **Fresh Notes** in Stock & Wastage) including **Boxes & Pieces**.
3. **Upload Weekly Petpooja Closing Stock Excel / Paste Table** every Saturday night or Sunday morning.
4. **Upload/Confirm Sales Batch & Menu Recipe BOM** so **Stock & Wastage** automatically highlights:
   - Exact **Chicken Pieces & Buns Bought vs Sold**
   - Top **High-Rupee Wastage Items**
   - **Negative Stock & Stockout Alerts** before placing Saturday's next indent!
