/*!
 * nukitchen-embed.js — the NuKitchen 3D designer, embeddable on a retailer's site.
 *
 * This is the file a retailer would paste. It is the HOST half of the
 * integration: it mounts the designer in an iframe, hands it the retailer's
 * catalog, and passes finished designs / parts lists back to the page.
 *
 *   <div id="nk-designer"></div>
 *   <script src="nukitchen-embed.js"></script>
 *   <script>
 *     NuKitchen.mount('#nk-designer', {
 *       retailer: 'your-shop-id',
 *       appUrl:   'https://<nukitchen embed url>',   // omit → preview placeholder
 *       catalog:  { currency: 'USD', lines: [...] },
 *       onAddToCart(order) { ... },                  // the designer's "Add to cart"
 *       onQuoteRequest(request) { ... },             // the designer's "Send my kitchen": the parts list
 *                                                    //   and a picture, for the shop to answer. The
 *                                                    //   designer has a button for each of the two you
 *                                                    //   give it; no cart? leave onAddToCart out
 *       onDesignSaved(design) { ... },               // optional
 *       tailored: true,                              // optional: shoppers see only the cabinets in your
 *                                                    //   catalog, by the line they pick. Left out: every
 *                                                    //   cabinet the designer has, and `unsold` names the
 *                                                    //   ones you do not sell
 *       launcher: { image, label, title },           // optional: a picture + button in the page;
 *                                                    //   the designer opens full screen on click,
 *                                                    //   `title` (the store's name) heads its bar, and
 *                                                    //   the quote and drawings a shopper prints.
 *                                                    //   `name` follows it ("Kitchen designer").
 *                                                    //   `buttons` (a selector) instead of image and
 *                                                    //   label: the page's own buttons open it, and
 *                                                    //   one with data-room="bathroom" starts there
 *       brand: { logo: '/logo.svg',                  // optional, every part of it: the store's own look.
 *                color: '#14213d',                   //   logo: stands in the bar for `title` (its alt text)
 *                barColor: '#ffffff' },              //   and on the quote a shopper prints. SVG, PNG, WebP or
 *                                                    //   JPEG up to 200 KB, on this site; one that is missing,
 *                                                    //   broken or too big leaves the title. color ('#rrggbb'):
 *                                                    //   the designer's buttons and picked tabs. barColor: the
 *                                                    //   bar; without it `color`, or white or black where the
 *                                                    //   logo would not show on that
 *       edition: 'contractor',                       // optional: a contractor's site, not a store. No
 *       onQuoteRequest(request) { ... },             //   prices, no catalog, no cart: the homeowner's
 *     });                                            //   "Send my design" lands here
 *   </script>
 *
 * Message protocol (window.postMessage, JSON objects, origin-checked both ways):
 *   every message:  { source: 'nukitchen', v: 1, type, payload }
 *   app  → host     'ready'         { appVersion }
 *   host → app      'init'          { retailer, catalog, parentOrigin, accepts: ['cart:add', 'quote:requested'] }
 *                                   accepts: the ones this page has a callback for
 *                                   + brand { name, logo (a data URL), color, barColor }: what the page gave
 *                                   of them; sent again when the logo loads after the designer
 *                                   + tailored: true when only the catalog's own cabinets are shown
 *   app  → host     'resize'        { height }                    (optional)
 *   app  → host     'design:saved'  { designId, name, shareUrl }
 *   app  → host     'cart:add'      { designId, lines: [{ sku, qty, name, unitPrice }] }
 *   app  → host     'quote:requested' { designId, name, items: [{ code, name, qty, unitPrice }],
 *                                       unsold: [{ name, qty }], picture }
 *                                   code, name, unitPrice: the shop's own (edition 'contractor' has no
 *                                   prices and no unsold); picture: a JPEG data URL, or null
 *
 * STATUS: the live app does not speak this protocol yet and cannot be framed
 * (it sends X-Frame-Options: SAMEORIGIN). Until it can, mount() without an
 * appUrl renders a clearly-labelled placeholder that emits the same events
 * through the same code path, so the host page can be built and tested now.
 */
(function () {
  'use strict';

  var PROTOCOL = 1;
  var SOURCE = 'nukitchen';

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === 'style') n.style.cssText = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  // One place every inbound event goes through — the real iframe and the
  // placeholder both call it, so the host's handlers are exercised identically.
  function dispatch(opts, type, payload) {
    if (type === 'cart:add' && typeof opts.onAddToCart === 'function') opts.onAddToCart(payload);
    if (type === 'quote:requested' && typeof opts.onQuoteRequest === 'function') opts.onQuoteRequest(payload);
    if (type === 'design:saved' && typeof opts.onDesignSaved === 'function') opts.onDesignSaved(payload);
    if (typeof opts.onEvent === 'function') opts.onEvent(type, payload);
  }

  // The buttons the page has something for: one without a callback would hand a kitchen to nobody.
  function accepts(opts) {
    return [typeof opts.onAddToCart === 'function' && 'cart:add',
      typeof opts.onQuoteRequest === 'function' && 'quote:requested'].filter(Boolean);
  }

  // ---- The store's own look (opts.brand) ----
  function hex(v) { return typeof v === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : null; }
  function rgb(h) {
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); });
  }
  function contrast(a, b) {   // WCAG: 1 (the same) to 21 (black on white)
    var l = [a, b].map(function (c) {
      c = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05;
    });
    return Math.max(l[0], l[1]) / Math.min(l[0], l[1]);
  }

  // The logo as data: the designer's page takes pictures from itself or as data, nothing else. Null when it
  // is missing, not a picture, too big, or will not draw.
  function loadLogo(url) {
    return fetch(url).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
      var type = b && b.type.split(';')[0].trim();
      if (!b || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(type) || !b.size || b.size > 200 * 1024) return null;
      return new Promise(function (done) {
        var file = new FileReader(), img = new Image();
        img.onload = function () { done(img); };
        img.onerror = file.onerror = function () { done(null); };
        file.onload = function () { img.src = file.result; };
        file.readAsDataURL(b.slice(0, b.size, type));
      });
    }).catch(function () { return null; });
  }

  // How much of a logo shows on a colour, 0 to 1: a navy logo on a navy bar is no logo. Its outline counts (a red
  // badge with white letters shows on yellow); a picture that fills its frame brings its own ground, and shows.
  function shows(img, ground) {
    try {
      var c = document.createElement('canvas'), g = c.getContext('2d'), under = rgb(ground), w = c.width = 200;
      var h = c.height = Math.max(1, Math.min(200, Math.round(200 * img.naturalHeight / img.naturalWidth) || 200));
      g.drawImage(img, 0, 0, w, h);
      var d = g.getImageData(0, 0, w, h).data, frame = 0, line = 0, seen = 0;
      var solid = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && d[4 * (y * w + x) + 3] > 127; };
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        if (!solid(x, y) || (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1))) continue;
        var i = 4 * (y * w + x);
        line++;
        if (!x || !y || x === w - 1 || y === h - 1) frame++;
        if (contrast([d[i], d[i + 1], d[i + 2]], under) >= 2) seen++;
      }
      return !line || frame > 1.9 * (w + h) ? 1 : seen / line;
    } catch (e) { return 1; }
  }

  // { name, color, bar, logo (an <img> with a data URL, or null), ready }; ready: the logo is in, or never will be.
  // With no `brand` it is the store's name alone. A contractor's site has no look of its own yet.
  function storeLook(opts) {
    var b = opts.brand || {}, name = b.name || (opts.launcher && opts.launcher.title) || '';
    if (opts.edition || !(opts.brand || name)) return null;
    var look = { name: name, color: hex(b.color), logo: null };
    look.bar = hex(b.barColor) || look.color;
    look.ready = (b.logo ? loadLogo(b.logo) : Promise.resolve(null)).then(function (img) {
      look.logo = img;
      if (!img || hex(b.barColor)) return;
      // no bar colour named: the store's own if the logo shows on it, else white or black, whichever shows more
      var enough = 0.9;
      if (look.bar && shows(img, look.bar) >= enough) return;
      look.bar = '#ffffff';
      if (shows(img, '#ffffff') < enough && shows(img, '#111614') > shows(img, '#ffffff')) look.bar = '#111614';
    });
    return look;
  }

  function designerName(opts) { return (opts.launcher && opts.launcher.name) || 'Kitchen designer'; }

  function mountLive(host, opts) {
    var appOrigin = new URL(opts.appUrl, location.href).origin;
    var src = new URL(opts.appUrl, location.href);
    src.searchParams.set('embed', '1');
    src.searchParams.set('retailer', opts.retailer || '');
    src.searchParams.set('parent', location.origin);
    if (opts.edition) src.searchParams.set('edition', opts.edition);
    if (opts.room) src.searchParams.set('room', opts.room);

    var frame = el('iframe', {
      src: src.toString(),
      title: designerName(opts),
      allow: 'fullscreen; clipboard-write',
      style: 'width:100%;height:' + (opts.fill ? '100%' : (opts.height || 720) + 'px') + ';border:0;display:block;border-radius:inherit;'
    });
    host.appendChild(frame);

    function send(type, payload) {
      frame.contentWindow.postMessage({ source: SOURCE, v: PROTOCOL, type: type, payload: payload }, appOrigin);
    }

    var look = opts.look, started = false;
    function init() {
      send('init', { retailer: opts.retailer, catalog: opts.catalog, parentOrigin: location.origin, accepts: accepts(opts), tailored: opts.tailored === true,
        brand: look ? { name: look.name, logo: look.logo ? look.logo.src : null, color: look.color, barColor: look.bar } : undefined });
    }
    if (look) look.ready.then(function () { if (started) init(); });

    window.addEventListener('message', function (e) {
      if (e.origin !== appOrigin || e.source !== frame.contentWindow) return;
      var m = e.data;
      if (!m || m.source !== SOURCE || m.v !== PROTOCOL) return;
      if (m.type === 'ready') {
        started = true;
        init();
      } else if (m.type === 'resize') {
        if (!opts.fill && m.payload && m.payload.height > 0) frame.style.height = Math.min(Math.max(m.payload.height, 480), 1400) + 'px';
      } else {
        dispatch(opts, m.type, m.payload);
      }
    });

    return { send: send, frame: frame };
  }

  // Base look for the launcher and the full-screen designer. Inserted FIRST in
  // <head>, so any rule the store writes for these classes wins.
  var CSS =
    '.nk-launch{position:relative;display:block;width:100%;padding:0;border:0;background:#111614;cursor:pointer;overflow:hidden;border-radius:inherit;font:inherit;color:inherit}' +
    '.nk-launch img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;transition:transform .4s ease}' +
    '.nk-launch:hover img{transform:scale(1.02)}' +
    '.nk-launch-label{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);white-space:nowrap;padding:14px 26px;border-radius:999px;background:#fff;color:#14201b;font-weight:700;font-size:1.05rem;box-shadow:0 6px 24px rgba(0,0,0,.25)}' +
    '.nk-launch:focus-visible{outline:3px solid #fff;outline-offset:-6px}' +
    '.nk-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#111614}' +
    '.nk-overlay[hidden]{display:none}' +
    '.nk-overlay-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 8px 6px 20px;background:#111614;color:#fff}' +
    '.nk-overlay-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:15px}' +
    '.nk-overlay-title span{font-weight:400;color:rgba(255,255,255,.65)}' +
    '.nk-overlay-close{flex:none;display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 12px 0 14px;border:0;border-radius:8px;background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:14px;font-weight:600;line-height:1;cursor:pointer}' +
    '.nk-overlay-close b{font-size:18px;font-weight:400}' +
    '.nk-overlay-close:hover{background:rgba(255,255,255,.2)}' +
    // the store's own look: its colour, and words on it in white or black, whichever reads
    '.nk-overlay-bar--store{background:var(--nk-bar);color:var(--nk-bar-ink);box-shadow:0 1px 0 rgba(0,0,0,.15);z-index:1}' +
    '.nk-overlay-bar--store .nk-overlay-title span{color:inherit}' +
    '.nk-overlay-bar--store .nk-overlay-close{background:none;color:inherit;box-shadow:inset 0 0 0 1px currentColor}' +
    '.nk-overlay-bar--store .nk-overlay-close:hover{background:var(--nk-bar-ink);color:var(--nk-bar)}' +
    '.nk-overlay-logo{display:inline-block;height:36px;width:auto;max-width:min(60vw,240px);margin:0 12px 0 0;object-fit:contain;object-position:left;vertical-align:middle}' +
    '@media (max-width:560px){.nk-overlay-logo+span{display:none}}' +   // a phone's bar has room for the logo alone
    '.nk-overlay iframe{flex:1;min-height:0}' +
    'html.nk-open{overflow:hidden}';
  function injectCss() {
    if (document.getElementById('nk-embed-css')) return;
    var s = el('style', { id: 'nk-embed-css' });
    s.textContent = CSS;
    document.head.insertBefore(s, document.head.firstChild);
  }

  // The bar in the store's colour, its logo in the place of its name.
  function dress(bar, title, look) {
    if (look.bar) {
      bar.classList.add('nk-overlay-bar--store');
      bar.style.setProperty('--nk-bar', look.bar);
      bar.style.setProperty('--nk-bar-ink', contrast(rgb(look.bar), [255, 255, 255]) >= 4.5 ? '#fff' : '#000');
    }
    if (!look.logo) return;
    look.logo.alt = look.name;
    look.logo.className = 'nk-overlay-logo';
    title.replaceChildren(look.logo, title.lastChild);
  }

  // A picture and a button in the page; the designer loads only on the first
  // click (the store's page pays nothing for it until then) and opens full
  // screen over the page, as the app is everywhere else. Closing keeps it, so
  // the design is there on the next open. Add to cart and Send my kitchen (a contractor's
  // Send my design) close it: the page's cart or form is what the shopper wants to see next.
  function mountLauncher(host, opts) {
    injectCss();
    var launches;
    if (opts.launcher.buttons) {
      launches = [].slice.call(document.querySelectorAll(opts.launcher.buttons));
    } else {
      launches = [el('button', { type: 'button', class: 'nk-launch' }, [
        opts.launcher.image ? el('img', { src: opts.launcher.image, alt: '', loading: 'lazy' }) : null,
        el('span', { class: 'nk-launch-label', text: opts.launcher.label || 'Design your kitchen in 3D' })
      ])];
      host.appendChild(launches[0]);
    }

    var overlay = null, live = null, opener = null, room = '';
    // Hide the designer, then hand the result to the page's own callback (none stays none: accepts()).
    function closeInto(callback) {
      return typeof callback === 'function' ? function (payload) { close(); callback(payload); } : undefined;
    }
    function close() {
      overlay.hidden = true;
      document.documentElement.classList.remove('nk-open');
      if (opener) opener.focus({ preventScroll: true });
    }
    function open(e) {
      opener = (e && e.currentTarget) || document.activeElement;
      var asked = (opener.getAttribute('data-room') || '').toLowerCase();
      if (!overlay) {
        room = asked || 'kitchen';   // where the designer starts when the button names no room
        // The bar says whose designer this is and how to get back to the store; a lone ✕
        // over a black band read as empty space (owner, 2026-10-27).
        var x = el('button', { type: 'button', class: 'nk-overlay-close', 'aria-label': 'Close the designer', title: 'Close (Esc)' },
          [el('span', { text: 'Close' }), el('b', { 'aria-hidden': 'true', text: '✕' })]);
        x.addEventListener('click', close);
        var name = (opts.look && opts.look.name) || opts.launcher.title;
        var title = el('div', { class: 'nk-overlay-title' }, [
          name ? document.createTextNode(name + ' · ') : null,
          el('span', { text: designerName(opts) })
        ]);
        var bar = el('div', { class: 'nk-overlay-bar' }, [title, x]);
        overlay = el('div', { class: 'nk-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': designerName(opts) }, [bar]);
        document.body.appendChild(overlay);
        if (opts.look) { dress(bar, title, opts.look); opts.look.ready.then(function () { dress(bar, title, opts.look); }); }
        live = mountLive(overlay, Object.assign({}, opts, {
          fill: true,
          room: asked,
          onAddToCart: closeInto(opts.onAddToCart),
          onQuoteRequest: closeInto(opts.onQuoteRequest)
        }));
      } else if (asked && asked !== room) {
        // The other room's button: the designer starts again on that room, and backs up the design
        // it had. replace(), so the browser's Back button does not step through the rooms.
        room = asked;
        var next = new URL(live.frame.src);
        next.searchParams.set('room', room);
        live.frame.contentWindow.location.replace(next.toString());
      }
      overlay.hidden = false;
      document.documentElement.classList.add('nk-open');
      live.frame.focus();
    }
    launches.forEach(function (b) { b.addEventListener('click', open); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && overlay && !overlay.hidden) close(); });
    return { open: open, close: close, get frame() { return live && live.frame; } };
  }

  function mountPlaceholder(host, opts) {
    var cat = opts.catalog || { lines: [] };
    var skuCount = cat.lines.reduce(function (n, l) { return n + (l.skus ? l.skus.length : 0); }, 0);
    var log = el('div', { class: 'nk-ph-log', text: 'Catalog handed to designer: ' + cat.lines.length + ' cabinet lines, ' + skuCount + ' SKUs.' });

    var simulate = el('button', { type: 'button', class: 'nk-ph-btn', text: 'Simulate “Add design to cart”' });
    simulate.addEventListener('click', function () {
      var order = typeof opts.sampleOrder === 'function' ? opts.sampleOrder() : { lines: [] };
      log.textContent = 'Designer sent cart:add — ' + order.lines.length + ' lines (simulated).';
      dispatch(opts, 'cart:add', order);
    });

    var box = el('div', { class: 'nk-ph' }, [
      el('span', { class: 'nk-ph-badge', text: 'PLACEHOLDER · not the live app' }),
      el('div', { class: 'nk-ph-grid', 'aria-hidden': 'true' }),
      el('div', { class: 'nk-ph-body' }, [
        el('strong', { class: 'nk-ph-title', text: 'The NuKitchen 3D designer loads here' }),
        el('p', { text: 'Shoppers draw their room, drop in cabinets from this store’s lines, and send the finished parts list straight to the cart. This box is a stand-in until the app is embed-ready.' }),
        simulate,
        log
      ])
    ]);
    host.appendChild(box);
    return { send: function () {}, frame: null };
  }

  window.NuKitchen = {
    version: '0.1.0-preview',
    mount: function (target, opts) {
      var host = typeof target === 'string' ? document.querySelector(target) : target;
      if (!host) throw new Error('NuKitchen.mount: no element for ' + target);
      opts = Object.assign({}, opts, { look: storeLook(opts || {}) });
      host.classList.add('nk-host');
      if (!opts.appUrl) return mountPlaceholder(host, opts);
      return opts.launcher ? mountLauncher(host, opts) : mountLive(host, opts);
    }
  };
})();
