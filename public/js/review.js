// Manager review page: every use case with its author, filters by status and department,
// and a status + comment form on each use case.
// Exposed as window.Review. Starts on its own when page-guard.js fires "auth:ready" on a
// page that has #review-app. The database only lets managers change status and comment.
(function () {
  'use strict';

  var L = window.UseCaseLogic;
  var U = window.UI;
  var D = window.DashboardLogic;

  var GENERIC = 'Something went wrong. Check your connection and try again.';

  // deps:
  //   service            a UseCaseService (required)
  //   loadDepartments()  -> Promise<[{ id, name }]>; default AuthService.fromConfig().listDepartments
  function init(root, deps) {
    var service = deps.service;
    var loadDepartments = deps.loadDepartments || function () {
      var auth = window.AuthService && window.AuthService.fromConfig();
      return auth ? auth.listDepartments() : Promise.reject(new Error('Not configured'));
    };

    var statusFilter = root.querySelector('[data-filter-status]');
    var departmentFilter = root.querySelector('[data-filter-department]');
    var countBox = root.querySelector('[data-filter-count]');
    var listBox = root.querySelector('[data-list]');

    var state = {
      rows: [],
      loaded: false,
      filters: { status: '', departmentId: '' }
    };

    // ---- departments filter ----

    function fillDepartments(list) {
      var keep = departmentFilter.value;
      U.setOptions(departmentFilter, [U.option('', 'All departments')].concat(
        list.map(function (d) { return U.option(d.id, d.name); })
      ));
      departmentFilter.value = keep;
      if (departmentFilter.value !== keep) departmentFilter.value = '';
    }

    // From the database; if that fails, from the departments found in the loaded rows.
    function loadDepartmentList() {
      return Promise.resolve()
        .then(function () { return loadDepartments(); })
        .then(function (list) { fillDepartments(list || []); }, function (err) {
          if (window.console) console.warn('Departments failed to load, using the ones in the list:', err);
          state.departmentsFromRows = true;
          fillFromRows();
        });
    }

    function fillFromRows() {
      var seen = {};
      var list = [];
      state.rows.forEach(function (row) {
        var name = L.departmentName(row);
        if (row.department_id && name && !seen[row.department_id]) {
          seen[row.department_id] = true;
          list.push({ id: row.department_id, name: name });
        }
      });
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      fillDepartments(list);
    }

    // ---- one use case ----

    function card(row) {
      var current = row;
      var id = row.id;

      var article = U.el('article', 'card review-card');
      article.setAttribute('data-id', id);
      article.setAttribute('aria-labelledby', 'review-title-' + id);

      var title = U.el('h2', 'review-title', row.title);
      title.id = 'review-title-' + id;
      var badgeSlot = U.el('span', 'review-badge');
      badgeSlot.appendChild(U.statusBadge(row.status));
      var head = U.append(U.el('div', 'review-head'), [title, badgeSlot]);

      var meta = U.el('p', 'review-meta', [
        'By ' + (L.authorName(row) || 'Unknown author'),
        L.departmentName(row) || 'No department',
        L.formatDate(row.created_at)
      ].filter(Boolean).join(' · '));

      var problem = U.el('p', 'review-problem', row.problem);

      var facts = U.el('dl', 'review-facts');
      [['AI tool', row.ai_tool], ['Hours / week', D.formatHours(row.hours_saved_per_week)]].forEach(function (pair) {
        facts.appendChild(U.append(U.el('div', 'review-fact'), [U.el('dt', null, pair[0]), U.el('dd', null, pair[1])]));
      });

      var imageButton = null;
      if (row.image_path) {
        imageButton = U.button('View image', 'btn-secondary btn-small', function () {
          U.openImage(function () { return service.signedUrl(current.image_path); }, 'Image for “' + current.title + '”');
        });
      }

      // status + comment form
      var form = U.el('form', 'review-form');
      form.setAttribute('novalidate', '');

      var statusId = 'review-status-' + id;
      var select = U.el('select', 'input select');
      select.id = statusId;
      select.name = 'status';
      L.STATUSES.forEach(function (s) { select.appendChild(U.option(s, s)); });
      select.value = row.status;
      var statusField = U.append(U.el('div', 'field'), [labelFor(statusId, 'Status'), select]);

      var commentId = 'review-comment-' + id;
      var textarea = U.el('textarea', 'input textarea');
      textarea.id = commentId;
      textarea.name = 'comment';
      textarea.rows = 3;
      textarea.maxLength = L.MAX_COMMENT;
      textarea.value = row.manager_comment || '';
      var counter = U.el('p', 'field-hint');
      counter.id = commentId + '-hint';
      textarea.setAttribute('data-hint-id', counter.id);
      textarea.setAttribute('aria-describedby', counter.id);
      var commentField = U.append(U.el('div', 'field'), [labelFor(commentId, 'Manager comment'), textarea, counter]);

      var save = U.el('button', 'btn btn-primary', 'Save');
      save.type = 'submit';
      var message = U.el('span', 'save-message');
      message.setAttribute('role', 'status');
      var actions = U.append(U.el('div', 'form-actions'), [save, message]);

      U.append(form, [U.append(U.el('div', 'review-form-row'), [statusField, commentField]), actions]);

      function updateCounter() {
        counter.textContent = textarea.value.length + ' / ' + L.MAX_COMMENT + ' characters';
      }

      function isDirty() {
        var savedComment = current.manager_comment == null ? null : current.manager_comment;
        return select.value !== current.status || L.cleanComment(textarea.value) !== savedComment;
      }

      function refresh() {
        updateCounter();
        save.disabled = !isDirty();
      }

      function setMessage(type, text) {
        message.className = 'save-message' + (type ? ' save-message--' + type : '');
        message.textContent = text || '';
      }

      function submit() {
        var error = L.validateComment(textarea.value);
        if (error) {
          U.showFieldError(textarea, error);
          textarea.focus();
          return Promise.resolve(false);
        }
        U.clearFieldError(textarea);
        if (!isDirty()) return Promise.resolve(false);

        save.disabled = true;
        select.disabled = true;
        textarea.disabled = true;
        save.textContent = 'Saving…';
        setMessage(null, '');

        return service.review(id, select.value, textarea.value).then(function (updated) {
          if (!updated.author && current.author) updated.author = current.author;
          current = updated;
          state.rows = state.rows.map(function (r) { return r.id === id ? updated : r; });
          U.clear(badgeSlot).appendChild(U.statusBadge(updated.status));
          select.value = updated.status;
          textarea.value = updated.manager_comment || '';
          setMessage('ok', 'Saved');
          return true;
        }, function (err) {
          if (window.console) console.error('Saving the review failed:', err);
          select.value = current.status;
          textarea.value = current.manager_comment || '';
          setMessage('error', (err && err.userMessage) || GENERIC);
          return false;
        }).then(function (ok) {
          save.textContent = 'Save';
          select.disabled = false;
          textarea.disabled = false;
          refresh(); // the card stays in place even if it no longer matches the filters
          return ok;
        });
      }

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submit();
      });
      form.addEventListener('input', function () { setMessage(null, ''); refresh(); });
      form.addEventListener('change', refresh);
      article.reviewSubmit = submit; // for tests
      refresh();

      return U.append(article, [head, meta, problem, facts, imageButton, form]);
    }

    function labelFor(id, text) {
      var label = U.el('label', 'label', text);
      label.htmlFor = id;
      return label;
    }

    // ---- list ----

    function updateCount() {
      if (!state.loaded) {
        countBox.textContent = '';
        return;
      }
      var shown = L.filterUseCases(state.rows, state.filters).length;
      countBox.textContent = 'Showing ' + shown + ' of ' + D.plural(state.rows.length, 'use case', 'use cases');
    }

    function render() {
      U.clear(listBox);
      updateCount();
      if (!state.rows.length) {
        listBox.appendChild(U.el('p', 'card empty', 'No use cases have been logged yet.'));
        return;
      }
      var shown = L.filterUseCases(state.rows, state.filters);
      if (!shown.length) {
        var box = U.el('div', 'card empty-state');
        U.append(box, [
          U.el('p', 'empty', 'No use cases match these filters.'),
          U.button('Clear filters', 'btn-secondary', function () { setFilters({ status: '', departmentId: '' }); })
        ]);
        listBox.appendChild(box);
        return;
      }
      shown.forEach(function (row) { listBox.appendChild(card(row)); });
    }

    function setFilters(filters) {
      state.filters = { status: filters.status || '', departmentId: filters.departmentId || '' };
      statusFilter.value = state.filters.status;
      departmentFilter.value = state.filters.departmentId;
      render();
    }

    function load() {
      state.loaded = false;
      updateCount();
      U.clear(listBox).appendChild(U.loadingBlock('Loading use cases…'));
      return service.listAll().then(function (rows) {
        state.rows = L.sortNewestFirst(rows);
        state.loaded = true;
        if (state.departmentsFromRows) fillFromRows();
        render();
      }, function (err) {
        if (window.console) console.error('Use cases failed to load:', err);
        U.clear(listBox).appendChild(U.errorBlock(
          'The use cases couldn’t be loaded.',
          (err && err.userMessage) || GENERIC,
          load
        ));
      });
    }

    statusFilter.addEventListener('change', function () {
      setFilters({ status: statusFilter.value, departmentId: departmentFilter.value });
    });
    departmentFilter.addEventListener('change', function () {
      setFilters({ status: statusFilter.value, departmentId: departmentFilter.value });
    });

    var rowsReady = load();
    return {
      state: state,
      ready: Promise.all([rowsReady, rowsReady.then(loadDepartmentList)]),
      load: load,
      render: render,
      setFilters: setFilters
    };
  }

  window.Review = { init: init };

  var started = false;
  document.addEventListener('auth:ready', function () {
    var root = document.getElementById('review-app');
    if (!root || started || !window.UseCaseService) return;
    var service = window.UseCaseService.fromConfig();
    if (!service) return;
    started = true;
    init(root, { service: service });
  });
})();
