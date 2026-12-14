// Employee page: summary cards, the always-visible "Log a new use case" form (left), and the
// user's own use cases, newest first (right). Edit / delete only before review; one optional
// image per use case.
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
  var CREATE_TEXT = { title: 'Log a new use case', sub: 'Takes under a minute.', submit: 'Save use case' };
  var EDIT_TEXT = { title: 'Edit use case', sub: 'You can change it until your manager reviews it.', submit: 'Save changes' };

  // 2 -> "2", 1.5 -> "1.5"
  function hoursNumber(value) {
    return D.formatHours(value).replace(/ h$/, '');
  }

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

    var form = root.querySelector('form');
    var formTitle = form.querySelector('.section-title');
    var formSub = form.querySelector('[data-form-sub]');
    var formAlert = form.querySelector('[data-form-alert]');
    var submitButton = form.querySelector('[type="submit"]');
    var cancelButton = form.querySelector('[data-cancel]');
    var toolGroup = form.querySelector('.tool-field');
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

    // ---- summary cards ----

    function renderSummary(loaded) {
      var s = L.summary(state.rows);
      var values = {
        inUseHours: D.formatHours(s.inUseHours),
        total: String(s.total),
        waiting: String(s.waiting),
        inUse: String(s.inUse)
      };
      Array.prototype.forEach.call(root.querySelectorAll('[data-summary]'), function (node) {
        node.textContent = loaded ? values[node.getAttribute('data-summary')] : '–';
      });
    }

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
          selectDepartment(state.editing ? state.editing.department_id : defaultDepartment);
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

    function titleCell(row) {
      var td = cell('Use case', 'c-title');
      U.append(td, [
        U.el('span', 'uc-title', row.title),
        row.problem ? U.el('span', 'uc-problem', row.problem) : null
      ]);
      if (row.image_path) {
        var open = U.el('button', 'image-link');
        open.type = 'button';
        open.appendChild(U.icon('image', 16));
        open.appendChild(document.createTextNode('View image'));
        open.setAttribute('aria-label', 'View the image for “' + row.title + '”');
        open.addEventListener('click', function () {
          U.openImage(function () { return service.signedUrl(row.image_path); }, 'Image for “' + row.title + '”');
        });
        td.appendChild(open);
      }
      return td;
    }

    function actionsCell(row) {
      var td = cell('Actions', 'c-actions');
      if (L.isReviewed(row)) {
        var lock = U.el('span', 'locked-note');
        lock.title = 'Reviewed by your manager, so it can’t be changed';
        lock.appendChild(U.icon('lock', 16));
        lock.appendChild(U.el('span', 'locked-text', 'Reviewed'));
        td.appendChild(lock);
        return td;
      }
      var edit = U.iconButton('edit', 'Edit “' + row.title + '”', null, function () { openEdit(row); });
      var del = U.iconButton('trash', 'Delete “' + row.title + '”', 'icon-button--danger', function () { remove(row, del); });
      return U.append(td, [edit, del]);
    }

    function rowFor(row) {
      var tr = U.el('tr');
      tr.setAttribute('data-id', row.id);
      if (state.editing && state.editing.id === row.id) tr.className = 'is-editing';

      var hours = cell('Hours / week', 'c-hours num');
      U.append(hours, [U.el('span', 'hours-num', hoursNumber(row.hours_saved_per_week)), U.el('span', 'hours-unit', ' h / week')]);

      var status = cell('Status', 'c-status');
      status.appendChild(U.statusBadge(row.status));

      var comment = cell('Manager comment', 'c-comment' + (row.manager_comment ? '' : ' c-comment--empty'));
      if (row.manager_comment) {
        U.append(comment, [U.el('span', 'comment-prefix', 'Manager: '), document.createTextNode(row.manager_comment)]);
      } else {
        comment.appendChild(muted('—'));
      }

      return U.append(tr, [
        titleCell(row),
        U.append(cell('AI tool', 'c-tool'), [document.createTextNode(row.ai_tool)]),
        hours,
        status,
        comment,
        actionsCell(row)
      ]);
    }

    function renderList() {
      U.clear(listBox);
      if (!state.rows.length) {
        var box = U.el('div', 'table-card empty-state');
        U.append(box, [
          U.el('p', 'empty', 'You haven’t logged a use case yet. Use the form to log your first one.')
        ]);
        listBox.appendChild(box);
        return;
      }
      var wrap = U.el('div', 'table-card');
      var table = U.el('table', 'mine-table');
      table.appendChild(U.el('caption', 'visually-hidden', 'Use cases logged by me, newest first'));
      var headRow = U.el('tr');
      [['Use case', 'c-title'], ['Tool', 'c-tool'], ['Hrs / wk', 'c-hours num'], ['Status', 'c-status'],
        ['Manager comment', 'c-comment'], ['Actions', 'c-actions']].forEach(function (h) {
        var th = U.el('th', h[1]);
        th.scope = 'col';
        if (h[0] === 'Actions') th.appendChild(U.el('span', 'visually-hidden', 'Actions'));
        else th.textContent = h[0];
        headRow.appendChild(th);
      });
      table.appendChild(U.append(U.el('thead'), [headRow]));
      var body = U.el('tbody');
      state.rows.forEach(function (row) { body.appendChild(rowFor(row)); });
      table.appendChild(body);
      wrap.appendChild(table);
      listBox.appendChild(wrap);
    }

    function load() {
      U.setAlert(listAlert, null);
      renderSummary(false);
      U.clear(listBox).appendChild(U.loadingBlock('Loading your use cases…'));
      return service.listMine(userId).then(function (rows) {
        state.rows = L.sortNewestFirst(rows);
        renderSummary(true);
        renderList();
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

    // The element that carries an error message: the radio group is one fieldset.
    function errorTarget(name) {
      return name === 'aiTool' ? toolGroup : field(name);
    }

    function readValues() {
      var values = {};
      FIELDS.forEach(function (name) { values[name] = field(name).value; });
      return values;
    }

    function setTool(value) {
      Array.prototype.forEach.call(form.querySelectorAll('input[name="aiTool"]'), function (radio) {
        radio.checked = radio.value === value;
      });
    }

    function showErrors(errors) {
      FIELDS.forEach(function (name) {
        if (errors[name]) U.showFieldError(errorTarget(name), errors[name]);
        else U.clearFieldError(errorTarget(name));
      });
    }

    function focusField(name) {
      var target = name === 'aiTool' ? form.querySelector('input[name="aiTool"]') : field(name);
      if (target && !target.disabled) target.focus();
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

    function setMode(text) {
      formTitle.textContent = text.title;
      formSub.textContent = text.sub;
      idleLabel = text.submit;
      submitButton.textContent = text.submit;
    }

    // Back to an empty "Log a new use case" form.
    function resetForm() {
      form.reset();
      FIELDS.forEach(function (name) { U.clearFieldError(errorTarget(name)); });
      U.clearFieldError(imageInput);
      U.setAlert(formAlert, null);
      dropObjectUrl();
      state.file = null;
      state.removeImage = false;
      state.editing = null;
      setPreview(null);
      readonly.hidden = true;
      cancelButton.hidden = true;
      form.classList.remove('log-form--editing');
      setMode(CREATE_TEXT);
      selectDepartment(defaultDepartment);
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

    // Loads a row into the form for editing (the form stays where it is).
    function openEdit(row) {
      resetForm();
      U.setAlert(listAlert, null);
      state.editing = row;
      setMode(EDIT_TEXT);
      form.classList.add('log-form--editing');
      cancelButton.hidden = false;

      field('title').value = row.title || '';
      field('problem').value = row.problem || '';
      setTool(row.ai_tool || '');
      selectDepartment(row.department_id || '');
      field('hours').value = row.hours_saved_per_week == null ? '' : String(row.hours_saved_per_week);
      fillReadonly(row);

      if (row.image_path) {
        var shown = state.urls[row.image_path];
        setPreview(shown || null);
        preview.hidden = false;
        if (!shown) {
          service.signedUrl(row.image_path).then(function (url) {
            state.urls[row.image_path] = url;
            if (state.editing === row && !state.file && !state.removeImage) setPreview(url);
          }, function () { /* the preview just stays empty */ });
        }
      }

      renderList(); // marks the row being edited
      if (form.scrollIntoView) form.scrollIntoView({ block: 'start', behavior: 'smooth' });
      field('title').focus();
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
        if (firstInvalid) focusField(firstInvalid);
        else imageInput.focus();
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
        resetForm();
        renderSummary(true);
        renderList();
        if (result.warning) U.setAlert(listAlert, 'warning', result.warning);
        else U.setAlert(listAlert, 'success', editing ? 'Use case updated.' : 'Use case saved with status Idea. Your manager will review it.');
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
        if (state.editing && state.editing.id === row.id) resetForm();
        renderSummary(true);
        renderList();
        U.setAlert(listAlert, 'success', 'Use case deleted.');
        return true;
      }, function (err) {
        if (window.console) console.error('Deleting the use case failed:', err);
        if (deleteButton) deleteButton.disabled = false;
        U.setAlert(listAlert, 'error', (err && err.userMessage) || GENERIC);
        return false;
      });
    }

    // ---- events ----

    cancelButton.addEventListener('click', function () {
      resetForm();
      renderList();
      field('title').focus();
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      submit();
    });
    // While typing, clear errors that are fixed; new errors wait for the next submit.
    form.addEventListener('input', recheck);
    form.addEventListener('change', recheck);
    function recheck(event) {
      var name = event.target.name;
      if (FIELDS.indexOf(name) === -1) return;
      var target = errorTarget(name);
      if (target.getAttribute('aria-invalid') !== 'true') return;
      if (!L.validateUseCase(readValues())[name]) U.clearFieldError(target);
    }
    imageInput.addEventListener('change', onImageChosen);
    removeImageButton.addEventListener('click', onRemoveImage);

    setMode(CREATE_TEXT);

    return {
      state: state,
      ready: Promise.all([load(), loadDepartmentList()]),
      load: load,
      openEdit: openEdit,
      resetForm: resetForm,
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
