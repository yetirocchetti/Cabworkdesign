// The sample contractor site: opens the designer, puts the design in the "Get a price" form, and shows
// the contractor what a homeowner's Send would land in their inbox. Nothing leaves the page.
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function lead(key) { return document.querySelector('[data-lead="' + key + '"]'); }

  // The kitchen pictured on this page, as the designer lists it.
  var SAMPLE = [];
  var design = null;   // { name, picture, items } once a design has been sent from the designer

  function showItems(items) {
    $('lead-items').replaceChildren.apply($('lead-items'), items.map(function (it) {
      var li = document.createElement('li');
      [it.qty, it.code || '', it.name].forEach(function (t) {
        var s = document.createElement('span'); s.textContent = t; li.appendChild(s);
      });
      return li;
    }));
  }
  showItems(SAMPLE);

  NuKitchen.mount('#home', {
    retailer: 'hollis-and-pine',
    appUrl: 'https://nukitchen-3d.vercel.app/embed.html',
    edition: 'contractor',
    launcher: { buttons: '[data-design]', title: 'Hollis & Pine' },
    onQuoteRequest: function (d) {
      design = d;
      var pieces = d.items.reduce(function (n, it) { return n + it.qty; }, 0);
      $('picked-name').textContent = d.name + ' · ' + pieces + (pieces === 1 ? ' piece' : ' pieces');
      if (d.picture) $('picked-img').src = d.picture;
      $('picked-img').hidden = !d.picture;
      $('slot').hidden = true;
      $('picked').hidden = false;
      $('ask-form').hidden = false;
      $('thanks').hidden = true;
      $('price').scrollIntoView();
      $('ask-form').elements.name.focus({ preventScroll: true });
    }
  });

  $('ask-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target.elements;
    ['name', 'phone', 'zip', 'note'].forEach(function (k) {
      var v = f[k].value.trim(), dd = lead(k);
      dd.textContent = v;
      if (dd.tagName === 'DD') dd.hidden = dd.previousElementSibling.hidden = !v;
    });
    // no design made: the contractor gets the name, the number and the note alone
    lead('picture').hidden = !(design && design.picture);
    if (design && design.picture) lead('picture').src = design.picture;
    lead('list').hidden = !design;
    if (design) showItems(design.items);
    $('thanks-name').textContent = f.name.value.trim().split(/\s+/)[0];
    e.target.hidden = true;
    $('thanks').hidden = false;
    $('thanks').focus({ preventScroll: true });
  });
})();
