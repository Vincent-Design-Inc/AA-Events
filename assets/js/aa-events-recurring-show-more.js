(function (factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
    return;
  }

  var controller = factory();

  function boot() {
    controller.init(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(function () {
  'use strict';

  function getConfig() {
    if (typeof window.aaEventsRecurrence !== 'object' || !window.aaEventsRecurrence) {
      return null;
    }
    return window.aaEventsRecurrence;
  }

  function appendItem(target, markup) {
    var wrapper = document.createElement('div');
    wrapper.className = 'aa-event-occurrence-item';
    wrapper.innerHTML = markup;
    target.appendChild(wrapper);
  }

  function resolveStatus() {
    return document.getElementById('aa-event-occurrence-status');
  }

  function numberWord(n) {
    var ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    var teens = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    var tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    if (n < 10) {
      return ones[n];
    }
    if (n < 20) {
      return teens[n - 10];
    }
    var t = Math.floor(n / 10);
    var u = n % 10;
    return tens[t] + (u ? '-' + ones[u] : '');
  }

  function announceDatesLoaded(status, offset, count) {
    // Polite live regions only re-announce when the text content actually
    // changes. Clearing the region first and reinserting the message after a
    // short delay guarantees the announcement fires on every click, even when
    // the same range of dates are added each time. The message announces the
    // 1-based range of positions in the full list so the user knows exactly
    // which dates they are now seeing.
    var start = offset + 1;
    var end = offset + count;
    var message = count === 1
      ? 'Date ' + numberWord(start) + ' added'
      : 'Dates ' + numberWord(start) + ' through ' + numberWord(end) + ' added';
    status.textContent = '';
    setTimeout(function () {
      status.textContent = message;
    }, 50);
  }

  function exhaustButton(button) {
    // Use aria-disabled rather than the disabled attribute so the button
    // remains focusable and the user's focus stays on the activated
    // control instead of being dropped when the final batch loads.
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-busy', 'false');
    button.__aaEventsExhausted = true;

    // Cache the original label once so successive calls are idempotent.
    var original = button.__aaEventsOriginalLabel || button.innerHTML;
    button.__aaEventsOriginalLabel = original;
    var textOnly = original.replace(/<i[^>]*>[\s\S]*?<\/i>/gi, '').trim();
    button.innerHTML = textOnly + ' — ' + 'all dates shown';
    button.setAttribute('aria-label', textOnly + ' — all dates shown');
  }

  function resolveTarget(button) {
    var target_selector = button.getAttribute('data-target');
    if (target_selector) {
      var explicit = document.querySelector(target_selector);
      if (explicit) {
        return explicit;
      }
    }

    // Walk up from the clicked button to the show-more wrapper, then look
    // for the occurrence list as a previous sibling. This works even when
    // the button itself lives inside a custom element (e.g. <x-button>)
    // that does not forward data-* attributes into its shadow tree.
    var wrapper = button.closest('.aa-event-show-more-wrapper');
    if (wrapper && wrapper.previousElementSibling) {
      var sibling = wrapper.previousElementSibling;
      if (sibling.classList && sibling.classList.contains('aa-event-occurrence-list')) {
        return sibling;
      }
    }

    var ancestor = button.parentElement;
    while (ancestor && !ancestor.classList.contains('aa-event-occurrence-list')) {
      ancestor = ancestor.parentElement;
    }
    return ancestor || button.parentNode;
  }

  function bind(button) {
    if (button.__aaEventsBound) {
      return;
    }
    button.__aaEventsBound = true;

    var config = getConfig();
    if (!config || !config.restUrl || !config.restNonce) {
      button.parentNode && button.parentNode.removeChild(button);
      return;
    }

    var target = resolveTarget(button);
    if (!target) {
      button.parentNode && button.parentNode.removeChild(button);
      return;
    }

    // Cache the button's visible label so we can replace it when the
    // last batch of dates has been loaded.
    button.__aaEventsOriginalLabel = button.innerHTML;

    button.addEventListener('click', function (event) {
      // Guard against double-clicks while a request is in flight and
      // against clicks after all dates have been loaded. The button
      // stays focusable in both states so focus is never dropped.
      if (button.__aaEventsBusy || button.__aaEventsExhausted) {
        event.preventDefault();
        return;
      }

      var offset = parseInt(button.getAttribute('data-offset') || '0', 10);
      var limit = parseInt(button.getAttribute('data-window') || '5', 10);
      var url = config.restUrl + '?offset=' + encodeURIComponent(offset) + '&limit=' + encodeURIComponent(limit);

      button.__aaEventsBusy = true;
      button.setAttribute('aria-busy', 'true');

      fetch(url, {
        credentials: 'same-origin',
        headers: { 'X-WP-Nonce': config.restNonce },
      })
        .then(function (response) {
          if (!response.ok) {
            throw new Error('Request failed: ' + response.status);
          }
          return response.json();
        })
        .then(function (payload) {
          var items = payload && payload.items ? payload.items : [];
          var index;
          var status = resolveStatus();

          for (index = 0; index < items.length; index += 1) {
            appendItem(target, items[index].markup);
          }

          if (items.length > 0 && status) {
            announceDatesLoaded(status, offset, items.length);
          }

          if (payload && payload.has_more) {
            button.setAttribute('data-offset', String(payload.next_offset));
            button.__aaEventsBusy = false;
            button.removeAttribute('aria-busy');
          } else {
            // Keep the button in the DOM and stop removing it so focus
            // stays on the activated control. Mark it aria-disabled and
            // update the label to communicate that no further dates
            // are available.
            exhaustButton(button);
          }
        })
        .catch(function () {
          button.__aaEventsBusy = false;
          button.removeAttribute('aria-busy');
        });
    });
  }

  function init(documentObject) {
    var buttons = documentObject.querySelectorAll('.aa-event-show-more');
    var index;

    for (index = 0; index < buttons.length; index += 1) {
      bind(buttons[index]);
    }
  }

  return { init: init };
});
