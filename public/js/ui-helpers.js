// Small DOM helpers shared by the logged-in pages (my use cases, review, manager dashboard).
// Data is always written with textContent, never innerHTML. Exposed as window.UI.
(function () {
  'use strict';

  var STATUS_CLASS = { 'Idea': 'idea', 'Testing': 'testing', 'In use': 'in-use', 'Rejected': 'rejected' };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function append(parent, children) {
    children.forEach(function (child) { if (child) parent.appendChild(child); });
    return parent;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function button(label, className, onClick) {
    var b = el('button', 'btn ' + (className || 'btn-secondary'), label);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  // Small stroke icons (decorative: the button around them carries the label).
  var ICONS = {
    edit: ['M3 15l1-4 8-8 3 3-8 8-4 1z'],
    trash: ['M3 5h12', 'M7 5V3h4v2', 'M5 5l1 10h6l1-10'],
    lock: ['M5 8V6a4 4 0 0 1 8 0v2', 'M4 8h10v7H4z'],
    image: ['M2.5 3.5h13v11h-13z', 'M2.5 12l4-4 3 3 2-2 4 4'],
    chart: ['M3 15V3', 'M3 15h12', 'M6 12V9', 'M9.5 12V6', 'M13 12V8'],
    table: ['M2.5 3.5h13v11h-13z', 'M2.5 7.5h13', 'M7 7.5v7']
  };
  var SVG = 'http://www.w3.org/2000/svg';

  function icon(name, size) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', String(size || 18));
    svg.setAttribute('height', String(size || 18));
    svg.setAttribute('viewBox', '0 0 18 18');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    (ICONS[name] || []).forEach(function (d) {
      var path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  // A 44px icon-only button with an accessible name.
  function iconButton(name, label, className, onClick) {
    var b = el('button', 'icon-button ' + (className || ''));
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.appendChild(icon(name));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  function option(value, text) {
    var node = el('option', null, text);
    node.value = value;
    return node;
  }

  function setOptions(select, options) {
    clear(select);
    options.forEach(function (o) { select.appendChild(o); });
  }

  // Status pill. The name is always written out, so meaning never depends on colour alone.
  function statusBadge(status) {
    return el('span', 'status-badge status-badge--' + (STATUS_CLASS[status] || 'idea'), status || 'Idea');
  }

  function statusClass(status) {
    return STATUS_CLASS[status] || 'idea';
  }

  // ---- field errors (same markup as the login / register forms) ----

  function showFieldError(input, message) {
    var id = input.id + '-error';
    var node = document.getElementById(id);
    if (!node) {
      node = el('p', 'field-error');
      node.id = id;
      (input.closest('.field') || input.parentNode).appendChild(node);
    }
    node.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    var hint = input.getAttribute('data-hint-id');
    input.setAttribute('aria-describedby', hint ? hint + ' ' + id : id);
  }

  function clearFieldError(input) {
    var node = document.getElementById(input.id + '-error');
    if (node) node.parentNode.removeChild(node);
    input.removeAttribute('aria-invalid');
    var hint = input.getAttribute('data-hint-id');
    if (hint) input.setAttribute('aria-describedby', hint);
    else input.removeAttribute('aria-describedby');
  }

  // type: 'error' | 'info' | 'success'. An empty message hides the box.
  function setAlert(box, type, message) {
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.className = 'form-alert form-alert--' + type;
    box.setAttribute('role', type === 'error' ? 'alert' : 'status');
    box.textContent = message;
    box.hidden = false;
  }

  // ---- states ----

  function loadingBlock(text) {
    var wrap = el('div', 'list-state');
    wrap.setAttribute('role', 'status');
    append(wrap, [
      el('span', 'skeleton skeleton--row'),
      el('span', 'skeleton skeleton--row'),
      el('span', 'visually-hidden', text || 'Loading…')
    ]);
    wrap.firstChild.setAttribute('aria-hidden', 'true');
    wrap.childNodes[1].setAttribute('aria-hidden', 'true');
    return wrap;
  }

  function errorBlock(title, message, onRetry) {
    var panel = el('div', 'card error-card');
    panel.setAttribute('role', 'alert');
    append(panel, [el('p', 'error-title', title), el('p', 'error-text', message)]);
    if (onRetry) panel.appendChild(button('Retry', 'btn-primary', onRetry));
    return panel;
  }

  // ---- large image dialog ----
  // getUrl() -> Promise<url>; called each time, so an expired signed URL is never reused.

  var dialog = null;

  function imageDialog() {
    if (dialog) return dialog;
    dialog = el('dialog', 'image-dialog');
    dialog.setAttribute('aria-label', 'Image');
    var close = button('Close', 'btn-secondary image-dialog-close', function () { closeDialog(); });
    var body = el('div', 'image-dialog-body');
    append(dialog, [close, body]);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) closeDialog(); // click on the backdrop
    });
    document.body.appendChild(dialog);
    return dialog;
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  function openImage(getUrl, altText) {
    var d = imageDialog();
    var body = d.querySelector('.image-dialog-body');
    clear(body).appendChild(el('p', 'empty', 'Loading image…'));
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');

    return Promise.resolve()
      .then(getUrl)
      .then(function (url) {
        var img = el('img', 'image-dialog-img');
        img.alt = altText || 'Attached image';
        img.src = url;
        clear(body).appendChild(img);
      }, function (err) {
        if (window.console) console.error('Image failed to load:', err);
        clear(body).appendChild(el('p', 'field-error', (err && err.userMessage) || 'The image couldn’t be loaded.'));
      });
  }

  window.UI = {
    el: el,
    append: append,
    clear: clear,
    button: button,
    icon: icon,
    iconButton: iconButton,
    option: option,
    setOptions: setOptions,
    statusBadge: statusBadge,
    statusClass: statusClass,
    showFieldError: showFieldError,
    clearFieldError: clearFieldError,
    setAlert: setAlert,
    loadingBlock: loadingBlock,
    errorBlock: errorBlock,
    openImage: openImage,
    closeDialog: closeDialog
  };
})();
