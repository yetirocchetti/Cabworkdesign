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
 *       onDesignSaved(design) { ... },               // optional
 *       launcher: { image, label, title },           // optional: a picture + button in the page;
 *                                                    //   the designer opens full screen on click,
 *                                                    //   `title` (the store's name) heads its bar.
 *                                                    //   `name` follows it ("Kitchen designer").
 *                                                    //   `buttons` (a selector) instead of image and
 *                                                    //   label: the page's own buttons open it, and
 *                                                    //   one with data-room="bathroom" starts there
 *       edition: 'contractor',                       // optional: a contractor's site, not a store. No
 *       onQuoteRequest(request) { ... },             //   prices, no catalog, no cart: the homeowner's
 *     });                                            //   "Send my design" lands here
 *   </script>
 *
 * Message protocol (window.postMessage, JSON objects, origin-checked both ways):
 *   every message:  { source: 'nukitchen', v: 1, type, payload }
 *   app  → host     'ready'         { appVersion }
 *   host → app      'init'          { retailer, catalog, parentOrigin }
 *   app  → host     'resize'        { height }                    (optional)
 *   app  → host     'design:saved'  { designId, name, shareUrl }
 *   app  → host     'cart:add'      { designId, lines: [{ sku, qty, name, unitPrice }] }
 *   app  → host     'quote:requested' { designId, name, items: [{ code, name, qty }], picture }
 *                                   edition 'contractor' only; picture: a JPEG data URL, or null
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

    window.addEventListener('message', function (e) {
      if (e.origin !== appOrigin || e.source !== frame.contentWindow) return;
      var m = e.data;
      if (!m || m.source !== SOURCE || m.v !== PROTOCOL) return;
      if (m.type === 'ready') {
        send('init', { retailer: opts.retailer, catalog: opts.catalog, parentOrigin: location.origin });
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
    '.nk-overlay iframe{flex:1;min-height:0}' +
    'html.nk-open{overflow:hidden}';
  function injectCss() {
    if (document.getElementById('nk-embed-css')) return;
    var s = el('style', { id: 'nk-embed-css' });
    s.textContent = CSS;
    document.head.insertBefore(s, document.head.firstChild);
  }

  // A picture and a button in the page; the designer loads only on the first
  // click (the store's page pays nothing for it until then) and opens full
  // screen over the page, as the app is everywhere else. Closing keeps it, so
  // the design is there on the next open. Add to cart (or a contractor's Send my
  // design) closes it: the page's cart or form is what the shopper wants to see next.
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
    // Hide the designer, then hand the result to the page's own callback.
    function closeInto(callback) {
      return function (payload) { close(); if (typeof callback === 'function') callback(payload); };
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
        var title = el('div', { class: 'nk-overlay-title' }, [
          opts.launcher.title ? document.createTextNode(opts.launcher.title + ' · ') : null,
          el('span', { text: designerName(opts) })
        ]);
        overlay = el('div', { class: 'nk-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': designerName(opts) },
          [el('div', { class: 'nk-overlay-bar' }, [title, x])]);
        document.body.appendChild(overlay);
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
      opts = opts || {};
      host.classList.add('nk-host');
      if (!opts.appUrl) return mountPlaceholder(host, opts);
      return opts.launcher ? mountLauncher(host, opts) : mountLive(host, opts);
    }
  };
})();
