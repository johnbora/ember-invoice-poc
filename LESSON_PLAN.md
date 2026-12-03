# Ember Engine → Live 3D Invoice: Hands-On Lesson Plan

> **Goal:** Understand every moving piece of this Travis Industries **FPX Linear + DaVinci Custom** 3D configurator and interactive invoice proof-of-concept so you can customize catalogs, tune the flame shader, drop in real dealer pricing, and expand it to iPhone/web production on your own.

---

## The Big-Picture Architecture (Read This First — 3 min)

Most web configurators break because the **3D viewer** and the **invoice/quote** are built as two disconnected systems. This scaffold uses a **single unidirectional data loop**:

```
Travis Catalog JSON/TS  (fpxLinear.ts, davinci.ts)
          │
          ▼
   Rules Resolver       (resolver.ts)  ← enforces requires / excludes / autoAdds
          │
          ▼
  ResolvedConfiguration (exact dimensions in inches, visual keys, itemized SKU lines, totals)
      ├──▶ 3D Ember Engine (FireplaceBuilder.ts + FlameShader.ts + EmberEngine.ts)
      ├──▶ Interactive Invoice Ledger (InvoicePanel.ts + @media print PDF + Vault YAML)
      └──▶ Shareable URL Hash (#cfg=...)  ← the web page literally IS the invoice
```

**Why "reduced WebGL" (Vanilla TypeScript + Vite + thin Three.js)?**
- Zero React / Next.js / heavy UI framework overhead (matches your vault's `AF-05` brief).
- Zero external 50 MB CAD files or texture downloads — geometry is generated parametrically in real meters (`IN = 0.0254`), and materials (hammered copper, herringbone brick, ledgestone, limestone) are generated procedurally on tiny offscreen canvases.
- WebGL2 baseline guarantees smooth 60fps on **both desktop and iPhone Safari**, with automatic resolution scaling if a phone gets warm.

---

## Module 1 — Project Scaffold & Dev Server (10 min)

### Files to read
- `package.json` — only **1 runtime dependency** (`three`) and 2 dev tools (`vite`, `typescript`).
- `vite.config.ts` — splits `three` into its own cached chunk for fast reloads.
- `index.html` — includes iPhone PWA meta tags (`viewport-fit=cover`, `apple-mobile-web-app-capable`), McLean's Hearth fonts, and a hidden `#print-sheet` container used when exporting a PDF invoice.

### Run it on your PC (and test on your iPhone!)
```powershell
cd c:\Users\xhoni\Vaults\mcleans-hearth-vault-v5\antigravity-experiments\ember-invoice
npm run dev
```
**To test live on your iPhone on the same Wi-Fi:**
```powershell
npx vite --host
```
Vite prints a `Network: http://192.168.x.x:5173/` address. Open that address in iPhone Safari — you can orbit with touch, test the stacked mobile layout, and tap **iPhone AR (.usdz)** to drop the fireplace into your room with Apple AR Quick Look.

### Check yourself
- [ ] You can explain why `three` is in `dependencies` while `vite` and `typescript` are in `devDependencies`.
- [ ] You ran `npm run dev` and orbited both an FPX 4415 and a DaVinci Bay 3-Sided unit.

---

## Module 2 — Data-Driven Travis Catalog & Compatibility Rules (20 min)

### Files to read
1. `src/catalog/types.ts` — defines the exact contract (`FireplaceProduct`, `OptionGroup`, `CatalogOption`, `ResolvedConfiguration`).
2. `src/catalog/fpxLinear.ts` — models **FPX 3615 / 4415 / 6015 HO GS2** with real viewing glass sizes (`42-1/8" × 13"`, `58-1/8" × 13"`), framing dimensions, CoolSmart TV Wall™ kit, and installation scopes.
3. `src/catalog/davinci.ts` — models **DaVinci Custom** modular configurations (`single-sided`, `see-thru`, `bay-3-sided`, `corner-left`, `corner-right`), modular spans (`36"`–`84"`), Safe Touch Glass™ heights (`12"`–`36"`), and RGB LED underlighting.
4. `src/catalog/resolver.ts` — the pure rules engine.

### Key concepts you just learned
- **Compatibility rules (`requires` / `excludes`):** Notice in `davinci.ts` that `Indoor/Outdoor Exterior Window Kit` has `requires: { layout: ['see-thru'] }`. If the customer switches from *See-Thru* to *Bay*, `resolveConfiguration()` automatically disables incompatible options and heals the configuration so an impossible Travis order can never be quoted.
- **Companion line items (`autoAdds`):** Picking *Travis Power Exhaust Vent + Custom Run Install* splits the invoice into two clean rows: **taxable equipment** (`TRAVIS-PV-KIT`) and **non-taxable install labor** (`MH-INST-PV`), so sales tax calculates accurately.
- **Sample pricing safety:** Every price/SKU is isolated in `fpxLinear.ts` and `davinci.ts`. When you drop in your Travis dealer price book, zero UI or 3D code needs to change.

### Hands-on mini-exercise
1. Open `src/catalog/fpxLinear.ts` and change the `basePrice` of `fpx-4415-ho-gs2` to your real dealer retail price.
2. Add a new option under `media` (e.g., *Tumbled Stones*) with a `swatchHex` and `mediaStyle: 'stones'`.
3. Watch it appear instantly in both the **Configure 3D** panel and the **Live Invoice** ledger.

---

## Module 3 — Parametric 3D Geometry & Procedural PBR Textures (25 min)

### Files to read
1. `src/engine/ProceduralMaterials.ts` — paints 256×256–512×512 textures onto offscreen `<canvas>` elements for **Hammered Copper**, **Herringbone Firebrick**, **Black Ledgestone**, **Bronze Patina**, **Brushed Nickel**, and **Limestone**, with matching bump maps so firelight catches every dimple and mortar joint.
2. `src/engine/FireplaceBuilder.ts` — builds the fireplace from real inch measurements converted via `const IN = 0.0254`.

### Key concepts you just learned
- **Why parametric geometry matters for DaVinci & FPX:** Changing a DaVinci from `48" × 12" Single-Sided` to `84" × 36" Bay (3-Sided)` doesn't download a new 3D file. `buildFireplaceAssembly()` recalculates the chase cheeks, glass return panes, burner span, framing stud cage, and camera anchors mathematically in <2 milliseconds.
- **InstancedMesh for crushed glass:** Instead of creating 180 separate Three.js mesh objects (180 draw calls), `shards` uses a single `THREE.InstancedMesh` (1 draw call!). That is classic "reduced WebGL" optimization for mobile GPUs.
- **X-Ray Framing & Clearance Overlay:** Turning on **X-Ray Clearances** makes the wall semi-transparent (`opacity: 0.24`), exposes the gold framing cage (`framingWidthIn × framingHeightIn × framingDepthIn`), draws the hatched non-combustible zone (FPX) vs. green zero-clearance zone (DaVinci), and lowers the ghost 65" TV box live when you toggle **CoolSmart TV Wall™**.
- **Bidirectional clicking (`tagInteractive`):** Every selectable mesh carries `userData.focusTarget` and `userData.groupId`. When you tap the fireback or glass in 3D, `EmberEngine` raycasts it and scrolls/highlights the matching row in the invoice.

### Hands-on mini-exercise
1. Open `src/engine/FireplaceBuilder.ts` and find `hearthElevation = 0.48` (~19"). Change it to `0.30` (~12" low hearth) and save — Vite hot-reloads the chase height immediately.
2. Notice how `arExportGroup` intentionally excludes the dark room floor and X-Ray lines so when a customer opens `.usdz` in iPhone AR, only the clean fireplace + wall surround lands in their living room.

---

## Module 4 — Custom GLSL Flame Shader & "The Fire Is the Light" (25 min)

### Files to read
1. `src/engine/FlameShader.ts` — raw GLSL vertex + fragment shaders.
2. `src/engine/EmberEngine.ts` — the animation loop (`loop`), dynamic point lights, adaptive DPR, and tab-visibility pause.

### Key concepts you just learned
- **Non-looping continuous noise:** `fbm()` layers 4 octaves of 2D value noise rotated by a matrix (`mat2(0.80, 0.60, -0.60, 0.80)`) and scrolled upward by monotonic `uTime`. Because it never wraps a texture, a viewer never sees a repeat.
- **Physical span scaling (`uSpanMeters`):** `float freqX = max(3.2, uSpanMeters * 5.2);` ensures an 84" DaVinci gets *more* individual gas flame tongues rather than a stretched, blurry flame.
- **McLean's Hearth flame gradient + blue gas base:** The shader blends your exact palette (`#8E2F35` → `#B25B3A` → `#E0A73F` → `#F7E7BC`) with a realistic blue ignition band right above the burner ports, plus bleed from the **Ember-Glo / DaVinci RGB LED** color.
- **Fire is the light:** In `EmberEngine.ts`, 2–3 `THREE.PointLight`s inside the firebox flicker using multi-harmonic sine waves and subtly shift hue (`setHSL`). Compare **Matte Black** vs. **Black Enamel Glass** vs. **Hand-Hammered Copper** in Evening mode to see why this single principle sells upgrades.
- **Mobile battery discipline:**
  - `document.hidden` pauses the loop completely.
  - `prefers-reduced-motion` slows the flame to a calm ember bed rather than freezing it.
  - If FPS dips below 42, `dprScale` automatically steps down (`0.85`, `0.70`) so iPhones stay smooth.

### Hands-on mini-exercise
1. In `src/engine/FlameShader.ts`, tweak `blueBand * 0.68` to `0.95` or `0.2` to see how gas-to-yellow flame tuning changes the appliance's realism.
2. Press **`F`** (toggle flame), **`X`** (toggle X-Ray clearances), and **`Escape`** (reset view).

---

## Module 5 — "The Page Is the Invoice" + Vault Integration (20 min)

### Files to read
1. `src/state/store.ts` — zero-framework reactive store + Base64URL `#cfg=...` hash serializer.
2. `src/ui/InvoicePanel.ts` — Configure tab + Marble paper Invoice Ledger + Lock/Sign workflow.
3. `src/state/exportVault.ts` — generates a 1:1 Obsidian markdown note matching `10.06 Invoice Workflow.md`.
4. `src/styles.css` — McLean's Hearth palette tokens, 45° chamfer `clip-path`, mobile split layout, and `@media print`.

### Key concepts you just learned
- **Serverless shareable 3D invoices:** Every change updates `#cfg=<base64url>` in the address bar. Click **Copy 3D Invoice Link**, open a new tab, and paste — the exact Travis model, options, client name, and Draft/Issued lock state reconstruct instantly with zero backend!
- **Shut-lane signature discipline:** In Draft mode you can edit every option, tax rate, and deposit percentage. Clicking **Sign & Lock Invoice** stamps `ISSUED`, records `signedBy`, and disables editing so a customer receives a locked spec.
- **Zero-pipeline PDF export:** Clicking **Print / Save PDF** (or pressing `Ctrl+P`) triggers `populatePrintSheet()` in `src/main.ts`, which calls `engine.captureStillDataUrl()` to bake the live 3D angle right into the Letter-size invoice sheet.
- **Vault bridge:** Clicking **Copy Vault YAML (10.06)** copies a ready-to-paste `IV-####` note for your Obsidian vault with `lines[]` formatted exactly as your Dataview invoice renderer expects.

---

## Module 6 — Publishing to GitHub Pages (Shareable Link, No PowerShell for Viewers) (15 min)

### Why viewers will NOT need PowerShell, Node, or Vite
Right now on your PC, `npm run dev` runs Vite locally to translate TypeScript into plain browser JavaScript. When you publish to **GitHub Pages**, GitHub's cloud computer runs `npm run build` for you automatically via `.github/workflows/deploy-pages.yml` and hosts the plain static files in `dist/` (HTML + CSS + JS) at a normal web address:

```text
https://<your-github-username>.github.io/<repo-name>/
```

Anyone you text or email that link to—on an iPhone, iPad, Mac, or PC—just taps the link and gets the live 3D fireplace + interactive invoice in Safari or Chrome immediately.

### What is already pre-configured for you in this folder
1. `vite.config.ts` has `base: './'` so all assets load cleanly from any GitHub Pages subfolder URL.
2. `.gitignore` keeps `node_modules/` and `dist/` out of git (GitHub builds `dist/` fresh every time you push).
3. `public/.nojekyll` tells GitHub Pages not to interfere with Vite's generated files.
4. `.github/workflows/deploy-pages.yml` automatically runs `npm ci` → `npm run build` → publishes to GitHub Pages every time you push to `main`.

### Step-by-Step: Publish Your Live Page (One-Time Setup)

> **Shut-lane reminder:** On a free GitHub account, GitHub Pages requires a **Public** repository. Never commit private dealer cost sheets or real customer personal data into a public repo. This POC uses sample pricing only.

#### Option A — Fastest Path (Using GitHub CLI `gh` in PowerShell)
1. Open PowerShell and move into the isolated experiment folder:
   ```powershell
   cd c:\Users\xhoni\Vaults\mcleans-hearth-vault-v5\antigravity-experiments\ember-invoice
   ```
2. Sign in to GitHub (skip if already signed in):
   ```powershell
   gh auth login
   ```
   *(Pick `GitHub.com` → `HTTPS` → `Login with a web browser`.)*
3. Create a brand-new standalone GitHub repo and push your local `main` branch in one command:
   ```powershell
   gh repo create ember-invoice-poc --public --source=. --remote=origin --push
   ```
4. Turn on GitHub Pages (using GitHub Actions) in your browser:
   - Open `https://github.com/<your-username>/ember-invoice-poc/settings/pages`
   - Under **Build and deployment → Source**, switch from *Deploy from a branch* to **GitHub Actions**.
5. Trigger the first deploy (if it didn't start automatically):
   - Open the **Actions** tab → click **Deploy Ember Invoice to GitHub Pages** → click **Run workflow** → **Run workflow**.
   - Wait ~45 seconds for the green checkmark. Your live URL appears right inside the **deploy** step!

#### Option B — Browser-Only Repo Creation (No `gh` CLI)
1. Go to `https://github.com/new`, name it `ember-invoice-poc`, set it to **Public**, leave *Add a README* unchecked, and click **Create repository**.
2. In PowerShell inside `antigravity-experiments\ember-invoice`, connect and push:
   ```powershell
   git remote add origin https://github.com/<your-username>/ember-invoice-poc.git
   git push -u origin main
   ```
3. Go to **Settings → Pages → Source** and pick **GitHub Actions**, then run the workflow in the **Actions** tab.

### Step-by-Step: Sharing a Specific Configured 3D Invoice
1. Open your live GitHub Pages URL (`https://<your-username>.github.io/ember-invoice-poc/`).
2. Configure the exact FPX Linear or DaVinci fireplace for your client.
3. Switch to **2. Live Invoice**, enter their name/property, optionally click **Sign & Lock Invoice**, and click **Copy 3D Invoice Link**.
4. Text or email that link (it contains `#cfg=...`). When the client taps it on their phone or laptop, it opens straight into **their exact configured 3D fireplace and itemized invoice**—zero downloads, zero PowerShell.

### Step-by-Step: Pushing Updates Later
Whenever you tweak prices, models, or shaders locally:
```powershell
cd c:\Users\xhoni\Vaults\mcleans-hearth-vault-v5\antigravity-experiments\ember-invoice
npm run build
git add .
git commit -m "Update FPX 4415 pricing and fireback options"
git push
```
GitHub Actions rebuilds and updates the live site automatically in ~45 seconds.

---

## Module 7 — From Proof of Concept to Production (Web + iPhone App)

When you are ready to graduate this experiment out of `antigravity-experiments/`:

1. **Replace Sample Data with Dealer Price Book:** Create a private JSON/CSV importer for Travis Industries FPX, Lopi, and DaVinci dealer price sheets + verified manual clearance tables (never commit dealer cost columns to a public frontend—only retail price!).
2. **Add Custom `.glb` Hero Logs & Faces (Optional):** Keep parametric walls/framing, and swap in lightweight (<300 KB Meshopt-compressed) `.glb` meshes for Travis's sculpted Driftwood/Birch logs and Artisan faces.
3. **Host on Cloudflare Pages + R2/KV (Clean Short Links):** Deploy `dist/` to Cloudflare Pages on your own domain (`invoice.mcleanshearth.com`). When you click **Sign & Lock**, store the immutable JSON under a clean short URL (`invoice.mcleanshearth.com/IV-0042`) instead of a long `#cfg=...` hash, and optionally attach a Stripe/ACH deposit link.
4. **Wrap for iPhone / iPad Showroom App (Capacitor):**
   - `npx cap init` + `npx cap add ios` wraps this exact `dist/` bundle in a native iOS app.
   - Add an Apple **RoomPlan (LiDAR)** plugin later so your field survey crew can scan a client's existing masonry opening and auto-load compatible Travis inserts + surround panels on site.
