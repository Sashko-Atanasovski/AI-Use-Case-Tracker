// Employee page: the user's own use cases (newest first), the "Log a use case" form,
// edit / delete before review, and one optional image per use case.
// Exposed as window.MyUseCases. Starts on its own when page-guard.js fires "auth:ready"
// on a page that has #my-use-cases-app.
(function () {
  'use strict';

  var L = window.UseCaseLogic;
  var U = window.UI;
  var D = window.DashboardLogic;

  var FIELDS = ['title', 'problem', 'aiTool', 'departmentId', 'hours'];
  var GENERIC = 'Something went wrong. Check your connection and try again.';
  var DEPARTMENTS_FAILED = 'Departments couldn’t be loaded. Reload the page to try again.';

  // deps:
  //   service            a UseCaseService (required)
  //   current            { user, profile } from page-guard.js (required)
  //   loadDepartments()  -> Promise<[{ id, name }]>; default AuthService.fromConfig().listDepartments
  //   confirm(message)   -> boolean; default window.confirm
  function init(root, deps) {
    var service = deps.service;
    var userId = deps.current.user.id;
    var defaultDepartment = (deps.current.profile && deps.current.profile.department_id) || '';
    var confirmFn = deps.confirm || function (message) { return window.confirm(message); };
    var loadDepartments = deps.loadDepartments || function () {
      var auth = window.AuthService && window.AuthService.fromConfig();
      return auth ? auth.listDepartments() : Promise.reject(new Error('Not configured'));
    };

    var openButton = root.querySelector('[data-open-form]');
    var formCard = root.querySelector('.form-card');
    var formTitle = formCard.querySelector('.card-title');
    var form = formCard.querySelector('form');
    var formAlert = form.querySelector('[data-form-alert]');
    var submitButton = form.querySelector('[type="submit"]');
    var cancelButton = form.querySelector('[data-cancel]');
    var imageInput = form.elements.image;
    var preview = form.querySelector('[data-image-preview]');
    var previewImg = form.querySelector('[data-image-preview-img]');
    var removeImageButton = form.querySelector('[data-remove-image]');
    var readonly = form.querySelector('[data-review-readonly]');
    var listAlert = root.querySelector('[data-list-alert]');
    var listBox = root.querySelector('[data-list]');
    var idleLabel = submitButton.textContent;

    var state = {
      rows: [],
      editing: null,       // the row being edited, or null when creating
      file: null,          // newly chosen image
      removeImage: false,  // remove the current image on save
      previewUrl: null,    // object URL of the chosen file
      busy: false,
      departmentsFailed: false,
      urls: {}             // image_path -> signed URL
    };

    // ---- departments ----

    function loadDepartmentList() {
      var select = form.elements.departmentId;
      select.disabled = true;
      U.setOptions(select, [U.option('', 'Loading departments…')]);
      return Promise.resolve()
        .then(function () { return loadDepartments(); })
        .then(function (list) {
          list = list || [];
          if (!list.length) {
            state.departmentsFailed = true;
            U.setOptions(select, [U.option('', 'No departments available')]);
            return;
          }
          U.setOptions(select, [U.option('', 'Choose a department')].concat(
            list.map(function (d) { return U.option(d.id, d.name); })
          ));
          select.disabled = false;
          if (!state.editing) selectDepartment(defaultDepartment);
          else selectDepartment(state.editing.department_id);
        }, function (err) {
          if (window.console) console.error('Departments failed to load:', err);
          state.departmentsFailed = true;
          U.setOptions(select, [U.option('', 'Couldn’t load departments')]);
        });
    }

    function selectDepartment(id) {
      var select = form.elements.departmentId;
      var exists = Array.prototype.some.call(select.options, function (o) { return o.value === id; });
      select.value = exists ? id : '';
    }

    // ---- list ----

    function cell(label, className) {
      var td = U.el('td', className);
      td.setAttribute('data-label', label);
      return td;
    }

    function muted(text) {
      return U.el('span', 'muted', text);
    }

    function imageCell(row) {
      var td = cell('Image', 'uc-image-cell');
      if (!row.image_path) {
        td.appendChild(muted('—'));
        td.appendChild(U.el('span', 'visually-hidden', 'No image'));
        return td;
      }
      var open = U.el('button', 'thumb-button');
      open.type = 'button';
      open.setAttribute('aria-label', 'Open the image for “' + row.title + '”');
      var img = U.el('img', 'thumb');
      img.alt = '';
      img.setAttribute('data-path', row.image_path);
      if (state.urls[row.image_path]) img.src = state.urls[row.image_path];
      img.addEventListener('error', function () { img.hidden = true; open.classList.add('thumb-button--text'); });
      open.appendChild(img);
      open.appendChild(U.el('span', 'thumb-label', 'View'));
      open.addEventListener('click', function () {
        U.openImage(function () { return service.signedUrl(row.image_path); }, 'Image for “' + row.title + '”');
      });
      td.appendChild(open);
      return td;
    }

    function actionsCell(row) {
      var td = cell('Actions', 'uc-actions');
      if (L.isReviewed(row)) {
        td.appendChild(muted('Reviewed, can’t be changed'));
        return td;
      }
      var edit = U.button('Edit', 'btn-secondary btn-small', function () { openForm(row); });
      edit.setAttribute('aria-label', 'Edit “' + row.title + '”');
      var del = U.button('Delete', 'btn-danger btn-small', function () { remove(row, del); });
      del.setAttribute('aria-label', 'Delete “' + row.title + '”');
      return U.append(td, [edit, del]);
    }

    function rowFor(row) {
      var tr = U.el('tr');
      tr.setAttribute('data-id', row.id);

      var titleCell = cell('Title', 'uc-title-cell');
      var meta = [L.departmentName(row), L.formatDate(row.created_at)].filter(Boolean).join(' · ');
      U.append(titleCell, [U.el('span', 'uc-title', row.title), meta ? U.el('span', 'uc-meta', meta) : null]);

      var statusCell = cell('Status');
      statusCell.appendChild(U.statusBadge(row.status));

      var commentCell = cell('Manager comment', 'uc-comment');
      commentCell.appendChild(row.manager_comment ? U.el('span', null, row.manager_comment) : muted('No comment yet'));

      return U.append(tr, [
        titleCell,
        U.append(cell('AI tool'), [document.createTextNode(row.ai_tool)]),
        U.append(cell('Hours / week', 'uc-hours'), [document.createTextNode(D.formatHours(row.hours_saved_per_week))]),
        statusCell,
        commentCell,
        imageCell(row),
        actionsCell(row)
      ]);
    }

    function emptyState() {
      var box = U.el('div', 'empty-state');
      return U.append(box, [
        U.el('p', 'empty', 'You haven’t logged a use case yet.'),
        U.button('Log a use case', 'btn-primary', function () { openForm(null); })
      ]);
    }

    function renderList() {
      U.clear(listBox);
      if (!state.rows.length) {
        listBox.appendChild(emptyState());
        return;
      }
      var table = U.el('table', 'uc-table');
      var caption = U.el('caption', 'visually-hidden', 'Your use cases, newest first');
      var head = U.el('thead');
      var headRow = U.el('tr');
      ['Title', 'AI tool', 'Hours / week', 'Status', 'Manager comment', 'Image', 'Actions'].forEach(function (name) {
        var th = U.el('th', null, name);
        th.scope = 'col';
        headRow.appendChild(th);
      });
      head.appendChild(headRow);
      var body = U.el('tbody');
      state.rows.forEach(function (row) { body.appendChild(rowFor(row)); });
      listBox.appendChild(U.append(table, [caption, head, body]));
    }

    // Signs every thumbnail that has no URL yet, in one request.
    function loadThumbnails() {
      var missing = state.rows
        .map(function (r) { return r.image_path; })
        .filter(function (p) { return p && !state.urls[p]; });
      if (!missing.length) return Promise.resolve();
      return service.signedUrls(missing).then(function (urls) {
        Object.keys(urls).forEach(function (p) { state.urls[p] = urls[p]; });
        Array.prototype.forEach.call(listBox.querySelectorAll('img[data-path]'), function (img) {
          var url = state.urls[img.getAttribute('data-path')];
          if (url && !img.getAttribute('src')) img.src = url;
        });
      }, function (err) {
        if (window.console) console.warn('Thumbnails failed to load:', err);
      });
    }

    function load() {
      U.setAlert(listAlert, null);
      U.clear(listBox).appendChild(U.loadingBlock('Loading your use cases…'));
      return service.listMine(userId).then(function (rows) {
        state.rows = L.sortNewestFirst(rows);
        renderList();
        return loadThumbnails();
      }, function (err) {
        if (window.console) console.error('Use cases failed to load:', err);
        U.clear(listBox).appendChild(U.errorBlock(
          'Your use cases couldn’t be loaded.',
          (err && err.userMessage) || GENERIC,
          load
        ));
      });
    }

    function upsertRow(row) {
      var others = state.rows.filter(function (r) { return r.id !== row.id; });
      state.rows = L.sortNewestFirst([row].concat(others));
    }

    // ---- form ----

    function field(name) {
      return form.elements[name];
    }

    function readValues() {
      var values = {};
      FIELDS.forEach(function (name) { values[name] = field(name).value; });
      return values;
    }

    function showErrors(errors) {
      FIELDS.forEach(function (name) {
        if (errors[name]) U.showFieldError(field(name), errors[name]);
        else U.clearFieldError(field(name));
      });
    }

    function setPreview(url) {
      if (url) {
        previewImg.src = url;
        preview.hidden = false;
      } else {
        previewImg.removeAttribute('src');
        preview.hidden = true;
      }
    }

    function dropObjectUrl() {
      if (state.previewUrl && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = null;
    }

    function resetForm() {
      form.reset();
      FIELDS.concat(['image']).forEach(function (name) { U.clearFieldError(field(name)); });
      U.setAlert(formAlert, null);
      dropObjectUrl();
      state.file = null;
      state.removeImage = false;
      setPreview(null);
      readonly.hidden = true;
    }

    function fillReadonly(row) {
      var statusBox = readonly.querySelector('[data-readonly-status]');
      var commentBox = readonly.querySelector('[data-readonly-comment]');
      U.clear(statusBox).appendChild(U.statusBadge(row.status));
      U.clear(commentBox).appendChild(row.manager_comment
        ? document.createTextNode(row.manager_comment)
        : muted('No comment yet'));
      readonly.hidden = false;
    }

    // row = null opens an empty "Log a use case" form.
    function openForm(row) {
      state.editing = row || null;
      resetForm();
      U.setAlert(listAlert, null);

      if (row) {
        formTitle.textContent = 'Edit use case';
        submitButton.textContent = idleLabel = 'Save changes';
        field('title').value = row.title || '';
        field('problem').value = row.problem || '';
        field('aiTool').value = row.ai_tool || '';
        selectDepartment(row.department_id || '');
        field('hours').value = row.hours_saved_per_week == null ? '' : String(row.hours_saved_per_week);
        fillReadonly(row);
        if (row.image_path) {
          var shown = state.urls[row.image_path];
          setPreview(shown || null);
          if (!shown) {
            service.signedUrl(row.image_path).then(function (url) {
              state.urls[row.image_path] = url;
              if (state.editing === row && !state.file && !state.removeImage) setPreview(url);
            }, function () { /* the preview just stays empty */ });
            preview.hidden = false;
          }
        }
      } else {
        formTitle.textContent = 'Log a use case';
        submitButton.textContent = idleLabel = 'Save use case';
        selectDepartment(defaultDepartment);
      }

      formCard.hidden = false;
      openButton.setAttribute('aria-expanded', 'true');
      if (formCard.scrollIntoView) formCard.scrollIntoView({ block: 'start', behavior: 'smooth' });
      field('title').focus();
    }

    function closeForm() {
      resetForm();
      state.editing = null;
      formCard.hidden = true;
      openButton.setAttribute('aria-expanded', 'false');
    }

    function setBusy(on) {
      state.busy = on;
      submitButton.disabled = on;
      cancelButton.disabled = on;
      submitButton.textContent = on ? (submitButton.getAttribute('data-busy-label') || idleLabel) : idleLabel;
      if (on) form.setAttribute('aria-busy', 'true');
      else form.removeAttribute('aria-busy');
    }

    function onImageChosen() {
      var file = imageInput.files && imageInput.files[0];
      var error = L.validateImage(file);
      if (error) {
        U.showFieldError(imageInput, error);
        imageInput.value = '';
        return;
      }
      U.clearFieldError(imageInput);
      if (!file) return;
      dropObjectUrl();
      state.file = file;
      state.removeImage = false;
      state.previewUrl = window.URL && URL.createObjectURL ? URL.createObjectURL(file) : null;
      setPreview(state.previewUrl);
      preview.hidden = false;
    }

    function onRemoveImage() {
      dropObjectUrl();
      state.file = null;
      imageInput.value = '';
      U.clearFieldError(imageInput);
      state.removeImage = Boolean(state.editing && state.editing.image_path);
      setPreview(null);
    }

    // Returns a Promise that settles when the form is idle again (used by tests).
    function submit() {
      if (state.busy) return Promise.resolve();
      U.setAlert(formAlert, null);

      var values = readValues();
      var errors = L.validateUseCase(values);
      if (state.departmentsFailed && errors.departmentId) errors.departmentId = DEPARTMENTS_FAILED;
      showErrors(errors);
      var imageError = state.file ? L.validateImage(state.file) : null;
      if (imageError) U.showFieldError(imageInput, imageError);

      var firstInvalid = FIELDS.filter(function (name) { return errors[name]; })[0];
      if (firstInvalid || imageError) {
        var input = firstInvalid ? field(firstInvalid) : imageInput;
        if (!input.disabled) input.focus();
        return Promise.resolve();
      }

      setBusy(true);
      var editing = state.editing;
      var image = state.file ? { file: state.file } : (state.removeImage ? { remove: true } : null);
      var request = editing
        ? service.saveEdit(userId, editing, values, image)
        : service.saveNew(userId, values, state.file);

      return Promise.resolve(request).then(function (result) {
        setBusy(false);
        upsertRow(result.row);
        closeForm();
        renderList();
        if (result.warning) U.setAlert(listAlert, 'warning', result.warning);
        else U.setAlert(listAlert, 'success', editing ? 'Use case updated.' : 'Use case saved with status Idea. Your manager will review it.');
        openButton.focus();
        return loadThumbnails();
      }, function (err) {
        if (window.console) console.error('Saving the use case failed:', err);
        setBusy(false);
        U.setAlert(formAlert, 'error', (err && err.userMessage) || GENERIC);
      });
    }

    // ---- delete ----

    function remove(row, deleteButton) {
      if (!confirmFn('Delete “' + row.title + '”? This can’t be undone.')) return Promise.resolve(false);
      if (deleteButton) deleteButton.disabled = true;
      U.setAlert(listAlert, null);
      return service.deleteUseCase(row).then(function () {
        state.rows = state.rows.filter(function (r) { return r.id !== row.id; });
        if (state.editing && state.editing.id === row.id) closeForm();
        renderList();
        U.setAlert(listAlert, 'success', 'Use case deleted.');
        openButton.focus();
        return true;
      }, function (err) {
        if (window.console) console.error('Deleting the use case failed:', err);
        if (deleteButton) deleteButton.disabled = false;
        U.setAlert(listAlert, 'error', (err && err.userMessage) || GENERIC);
        return false;
      });
    }

    // ---- events ----

    openButton.addEventListener('click', function () {
      if (formCard.hidden || state.editing) openForm(null);
      else closeForm();
    });
    cancelButton.addEventListener('click', function () {
      closeForm();
      openButton.focus();
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      submit();
    });
    // While typing, clear errors that are fixed; new errors wait for the next submit.
    form.addEventListener('input', function (event) {
      var input = event.target;
      if (FIELDS.indexOf(input.name) === -1 || input.getAttribute('aria-invalid') !== 'true') return;
      var errors = L.validateUseCase(readValues());
      if (!errors[input.name]) U.clearFieldError(input);
    });
    imageInput.addEventListener('change', onImageChosen);
    removeImageButton.addEventListener('click', onRemoveImage);

    return {
      state: state,
      ready: Promise.all([load(), loadDepartmentList()]),
      load: load,
      openForm: openForm,
      closeForm: closeForm,
      submit: submit,
      remove: remove
    };
  }

  window.MyUseCases = { init: init };

  var started = false;
  document.addEventListener('auth:ready', function (event) {
    var root = document.getElementById('my-use-cases-app');
    if (!root || started || !window.UseCaseService) return;
    var service = window.UseCaseService.fromConfig();
    if (!service) return;
    started = true;
    init(root, { service: service, current: event.detail });
  });
})();
