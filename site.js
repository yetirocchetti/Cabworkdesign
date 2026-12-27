// The sample contractor site: opens the designer and puts the design that comes back in the "Get a
// price" form. Nothing leaves the page.
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }

  NuKitchen.mount('#home', {
    retailer: 'hollis-and-pine',
    appUrl: 'https://nukitchen-3d.vercel.app/embed.html',
    edition: 'contractor',
    launcher: { buttons: '[data-design]', title: 'Hollis & Pine' },
    onQuoteRequest: function (d) {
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
    $('thanks-name').textContent = e.target.elements.name.value.trim().split(/\s+/)[0];
    e.target.hidden = true;
    $('thanks').hidden = false;
    $('thanks').focus({ preventScroll: true });
    $('price').scrollIntoView();
  });
})();
