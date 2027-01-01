# Cabworkdesign

[cabworkdesign.com](https://cabworkdesign.com) shows a contractor the website [Kick & Crown](https://kickandcrown.app) could make for them. **Hollis & Pine**, kitchen and bath design and remodeling, is made up; the white strip on top and the white block at the end are Kick & Crown talking to the contractor.

- `index.html`, `site.css`, `site.js`: the contractor's site. Kitchens and bathrooms get equal room on it. They design the jobs themselves; a homeowner may also start one in the 3D designer, as an extra. Its form sends nothing, and the reviews are marked as examples.
- `photos/`: cut from the owner's cabinet photos. Three kinds are ours: `*-drawn` are pictures out of the designer, drawn to match the finished photo from the same spot (the two sliders); `step-measure`, `step-design` and `step-price` are Blender still lifes; `share.jpg` is what a shared link shows. The five steps follow one job, the kitchen at 12 Elm Street.
- It opens the designer with `edition: 'contractor'`: no prices, no cabinet list, and "Send my design" in place of "Add to cart". A button with `data-room="bathroom"` starts it on a bathroom once the live designer knows that (NuKitchen, branch `claude/embed-bathroom`); until then it starts on a kitchen, with Bathroom one tab away.
- `password.html`, `gate.js`: the whole site is behind a password (owner, 2027-01-01), kept only as its SHA-256. A page that loads `gate.js` sends a visitor without the one-day cookie to `password.html`, and back once they are in. A new page needs that script tag too. It keeps visitors out, nothing more: this repo is public.
- `store/`: **Hollis & Pine Cabinet Supply**, the made-up cabinet shop. The version with the shop as the front page is saved: branch `store-front-page`, tag `cabinet-store-2026-12-26`.
- `landing/`: pictures and the font from the November landing page.
- `store/index.html`: the storefront (header, hero, four cabinet lines, the "Design Your Kitchen" section, a cart drawer).
- `store/nukitchen-embed.js`: the file a retailer would paste. `NuKitchen.mount('#el', { retailer, appUrl, catalog, onAddToCart })` mounts the designer in an iframe and passes messages both ways with `postMessage`. The protocol and every option are documented at the top of the file. `launcher.title` is the shop's name: it stands in the bar and on the quote and drawings a shopper prints. A shop's own look is `brand: { logo, color, barColor }`; `tailored: true` shows shoppers only the cabinets in the shop's catalog, by the line they pick (left out: every cabinet the designer has); `onQuoteRequest` adds a "Send my kitchen" button, or stands in for the cart where there is none.

**Status:** live. `appUrl` is NuKitchen's production `embed.html`, in launcher mode: `store/kitchen.webp` with a "Design your kitchen in 3D" button, and the designer opens full screen on click. The designer only runs inside `https://cabworkdesign.com` (its allowlist), so the site must be served over HTTPS (Settings → Pages → Enforce HTTPS). Without an `appUrl`, `mount()` shows a labelled placeholder whose "Simulate" button sends a sample parts list through the same `cart:add` path.

## WordPress version (for building the NuKitchen WordPress plugin)

The same store as a WordPress theme: `wordpress/hollis-pine/`, and the NuKitchen plugin: `wordpress/nukitchen/`. The static site above stays as it is.

**Run it locally, no Docker** (Node only; the designer from `npm run dev:web` in nukitchen-3d on :5173):

```
npx @wp-playground/cli@3.1.57 server --port=9400 --login \
  --mount=./wordpress/hollis-pine:/wordpress/wp-content/themes/hollis-pine \
  --mount=./wordpress/nukitchen:/wordpress/wp-content/plugins/nukitchen \
  --blueprint=./wordpress/local-blueprint.json
```

http://127.0.0.1:9400. The blueprint turns on the theme and the plugin and points the plugin at the local designer. Changes to the theme and plugin files show on reload; the site itself is gone when the server stops.

**Or with Docker:** `npx @wordpress/env start` (http://localhost:8888, admin / password). `.wp-env.json` loads the theme and the plugin; the plugin points at the production designer.

### The plugin (`wordpress/nukitchen/`)

- `[nukitchen]` on any page mounts the designer there (`assets/nukitchen-embed.js`, the same host script as the static site, and `assets/nukitchen-wp.js`).
- **On the page** (default): a picture of a kitchen with a "Design your kitchen in 3D" button. The designer loads only on the click and opens full screen over the page; × closes it and keeps the design, and Add to cart closes it and opens the store's cart. Or set it to show the designer itself in the page. The picture is `assets/kitchen.webp`, and the `nukitchen_launcher_image` filter swaps it.
- **Settings → NuKitchen:** store ID, all of the designer's cabinets or only the shop's, logo, color, color of the top bar, on the page, button text, designer address (default the production `embed.html`), height in the page.
- **Catalog:** the page sets `window.nukitchenCatalog`, or PHP returns it from the `nukitchen_catalog` filter.
- **Cart:** "Add to cart" in the designer fires `nukitchen:cart-add` on `document`; the store's cart listens. A WooCommerce adapter is next.
- The designer only runs inside a site on its allowlist (nukitchen-3d `src/embed/retailer.js` `EMBED_PARENTS` and `vercel.json`). Localhost is allowed in development.

**Quick look in the browser, no install:** [open in WordPress Playground](https://playground.wordpress.net/?blueprint-url=https://raw.githubusercontent.com/yetirocchetti/Cabworkdesign/wordpress/wordpress/blueprint.json). It runs entirely in your tab, and changes vanish when you close it.

**What a plugin hooks into:**
- **The designer slot.** If a plugin registers the `[nukitchen]` shortcode, the "Design your kitchen" section renders it. Without one, the theme shows its own placeholder, the same one as the static site.
- **The catalog.** `window.HollisPine.catalog` (also `window.nukitchenCatalog`): four lines, each with SKUs such as `AS-B30` and the generic code (`B30`) that NuKitchen matches to its models.
- **The cart.** Call `HollisPine.addToCart({ name, lines: [{ sku, name, qty, unitPrice }] })`, or fire `document.dispatchEvent(new CustomEvent('nukitchen:cart-add', { detail: order }))`. The cart is the theme's own demo cart, not WooCommerce.
