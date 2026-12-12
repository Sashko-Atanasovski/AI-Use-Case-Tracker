// Eye button that shows or hides a password field.
// Markup: <button type="button" class="password-toggle" aria-controls="{inputId}"
//          aria-pressed="false" aria-label="Show password"> with an eye and an eye-slash SVG.
// CSS picks the icon from aria-pressed. Exposed as window.PasswordToggle.
(function () {
  'use strict';

  // Flips the input named by the button's aria-controls, and only that input.
  // Changing `type` keeps the value; the cursor position is restored where the browser allows it.
  function toggle(button) {
    var input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) return;

    var show = input.type === 'password';
    var start = input.selectionStart;
    var end = input.selectionEnd;

    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-pressed', show ? 'true' : 'false');
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');

    if (start != null && end != null) {
      try { input.setSelectionRange(start, end); } catch (e) { /* not supported for this type */ }
    }
  }

  function init(root) {
    var buttons = (root || document).querySelectorAll('.password-toggle');
    Array.prototype.forEach.call(buttons, function (button) {
      if (button.dataset.toggleReady) return; // init twice is harmless
      button.dataset.toggleReady = 'true';
      button.addEventListener('click', function () { toggle(button); });
    });
  }

  window.PasswordToggle = { init: init, toggle: toggle };

  document.addEventListener('DOMContentLoaded', function () { init(document); });
})();
