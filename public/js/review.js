// Manager review page: every use case with its author in one table ("Review queue"),
// search + status + department filters, and an inline status select and comment per row.
// Exposed as window.Review. Starts on its own when page-guard.js fires "auth:ready" on a
// page that has #review-app. The database only lets managers change status and comment.
(function () {
  'use strict';

  var L = window.UseCaseLogic;
  var U = window.UI;
  var D = window.DashboardLogic;

  var GENERIC = 'Something went wrong. Check your connection and try again.';
  var PAGE_SIZE = 10;
  var NO_FILTERS = { status: '', departmentId: '', search: '' };

  // deps:
  //   service            a UseCaseService (required)
  //   loadDepartments()  -> Promise<[{ id, name }]>; default AuthService.fromConfig().listDepartments
  //   pageSize           rows shown before "Show more" (default 10)
  function init(root, deps) {
    var service = deps.service;
    var pageSize = deps.pageSize || PAGE_SIZE;
    var loadDepartments = deps.loadDepartments || function () {
      var auth = window.AuthService && window.AuthService.fromConfig();
      return auth ? auth.listDepartments() : Promise.reject(new Error('Not configured'));
    };

    var searchFilter = root.querySelector('[data-filter-search]');
    var statusFilter = root.querySelector('[data-filter-status]');
    var departmentFilter = root.querySelector('[data-filter-department]');
    var countBox = root.querySelector('[data-filter-count]');
    var moreButton = root.querySelector('[data-show-more]');
    var listBox = root.querySelector('[data-list]');

    var state = {
      rows: [],
      loaded: false,
      filters: { status: '', departmentId: '', search: '' },
      limit: pageSize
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

    // ---- one table row ----

    function cell(className, label) {
      var td = U.el('td', className);
      if (label) td.setAttribute('data-label', label);
      return td;
    }

    function tableRow(row) {
      var current = row;
      var id = row.id;

      var tr = U.el('tr', 'review-row');
      tr.setAttribute('data-id', id);

      // Author
      var author = cell('c-author', 'Author');
      U.append(author, [
        U.el('span', 'uc-author', L.authorName(row) || 'Unknown author'),
        U.el('span', 'uc-sub', L.departmentName(row) || 'No department')
      ]);

      // Use case
      var titleCell = cell('c-title', 'Use case');
      var titleId = 'review-title-' + id;
      var title = U.el('span', 'uc-title', row.title);
      title.id = titleId;
      var sub = U.el('span', 'uc-sub', 'Logged ' + L.formatDate(row.created_at).replace(/ \d{4}$/, ''));
      U.append(titleCell, [title, sub]);
      if (row.problem) {
        var problem = U.el('span', 'uc-problem', row.problem);
        titleCell.appendChild(problem);
      }
      if (row.image_path) {
        var imageLink = U.el('button', 'image-link');
        imageLink.type = 'button';
        U.append(imageLink, [U.icon('image', 16), document.createTextNode('View image')]);
        imageLink.addEventListener('click', function () {
          U.openImage(function () { return service.signedUrl(current.image_path); }, 'Image for “' + current.title + '”');
        });
        titleCell.appendChild(imageLink);
      }

      var tool = cell('c-tool', 'Tool');
      tool.textContent = row.ai_tool;

      var hours = cell('c-hours num', 'Hrs / wk');
      U.append(hours, [
        U.el('span', 'hours-num', D.formatHours(row.hours_saved_per_week).replace(/ h$/, '')),
        U.el('span', 'hours-unit', ' h / week')
      ]);

      // Status select, tinted by its value
      var statusCell = cell('c-status', 'Status');
      var select = U.el('select', 'status-select');
      select.id = 'review-status-' + id;
      select.name = 'status';
      select.setAttribute('aria-label', 'Status of “' + row.title + '”');
      L.STATUSES.forEach(function (s) { select.appendChild(U.option(s, s)); });
      select.value = row.status;
      statusCell.appendChild(select);

      // Comment + Save
      var commentCell = cell('c-review', 'Manager comment');
      var form = U.el('form', 'review-inline');
      form.setAttribute('novalidate', '');
      var input = U.el('input', 'input input--compact comment-input');
      input.type = 'text';
      input.id = 'review-comment-' + id;
      input.name = 'comment';
      input.maxLength = L.MAX_COMMENT;
      input.placeholder = 'Add a comment';
      input.setAttribute('aria-label', 'Manager comment on “' + row.title + '”');
      input.value = row.manager_comment || '';
      var save = U.el('button', 'btn btn-small save-button', 'Saved');
      save.type = 'submit';
      var fieldWrap = U.append(U.el('div', 'field review-inline-field'), [input]);
      U.append(form, [U.append(U.el('div', 'review-inline-row'), [fieldWrap, save])]);
      var message = U.el('p', 'save-message');
      message.setAttribute('role', 'status');
      U.append(commentCell, [form, message]);

      // The status select sits in its own cell; Save sends status and comment together.

      function isDirty() {
        var savedComment = current.manager_comment == null ? null : current.manager_comment;
        return select.value !== current.status || L.cleanComment(input.value) !== savedComment;
      }

      function refresh() {
        select.className = 'status-select status-select--' + U.statusClass(select.value);
        var dirty = isDirty();
        save.className = 'btn btn-small save-button ' + (dirty ? 'btn-primary' : 'save-button--saved');
        save.textContent = dirty ? 'Save' : 'Saved';
        save.disabled = !dirty;
        tr.classList.toggle('is-dirty', dirty);
      }

      function setMessage(type, text) {
        message.className = 'save-message' + (type ? ' save-message--' + type : '');
        message.textContent = text || '';
      }

      function submit() {
        var error = L.validateComment(input.value);
        if (error) {
          U.showFieldError(input, error);
          input.focus();
          return Promise.resolve(false);
        }
        U.clearFieldError(input);
        if (!isDirty()) return Promise.resolve(false);

        save.disabled = true;
        select.disabled = true;
        input.disabled = true;
        save.textContent = 'Saving…';
        setMessage(null, '');

        return service.review(id, select.value, input.value).then(function (updated) {
          if (!updated.author && current.author) updated.author = current.author;
          if (!updated.department && current.department) updated.department = current.department;
          current = updated;
          state.rows = state.rows.map(function (r) { return r.id === id ? updated : r; });
          select.value = updated.status;
          input.value = updated.manager_comment || '';
          return true;
        }, function (err) {
          if (window.console) console.error('Saving the review failed:', err);
          select.value = current.status;
          input.value = current.manager_comment || '';
          setMessage('error', (err && err.userMessage) || GENERIC);
          return false;
        }).then(function (ok) {
          select.disabled = false;
          input.disabled = false;
          refresh(); // the row stays in place even if it no longer matches the filters
          return ok;
        });
      }

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submit();
      });
      input.addEventListener('input', function () { setMessage(null, ''); refresh(); });
      select.addEventListener('change', function () { setMessage(null, ''); refresh(); });
      tr.reviewSubmit = submit; // for tests
      refresh();

      return U.append(tr, [author, titleCell, tool, hours, statusCell, commentCell]);
    }

    function table(rows) {
      var wrap = U.el('div', 'table-card');
      var t = U.el('table', 'review-table');
      var caption = U.el('caption', 'visually-hidden', 'Use cases from your team, newest first');
      var thead = U.el('thead');
      var headRow = U.el('tr');
      [['Author'], ['Use case'], ['Tool'], ['Hrs / wk', 'num'], ['Status'], ['Manager comment']].forEach(function (h) {
        var th = U.el('th', h[1] || null, h[0]);
        th.scope = 'col';
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      var tbody = U.el('tbody');
      rows.forEach(function (row) { tbody.appendChild(tableRow(row)); });
      U.append(t, [caption, thead, tbody]);
      wrap.appendChild(t);
      return wrap;
    }

    // ---- list ----

    function updateFoot(shownCount, matchCount) {
      if (!state.loaded) {
        countBox.textContent = '';
        moreButton.hidden = true;
        return;
      }
      var filtered = state.filters.status || state.filters.departmentId || state.filters.search;
      var total = filtered ? matchCount : state.rows.length;
      countBox.textContent = 'Showing ' + shownCount + ' of ' + total +
        (filtered ? ' matching' : '') + ', newest first';
      moreButton.hidden = shownCount >= matchCount;
    }

    function render() {
      U.clear(listBox);
      if (!state.loaded) {
        updateFoot(0, 0);
        return;
      }
      if (!state.rows.length) {
        updateFoot(0, 0);
        countBox.textContent = '';
        listBox.appendChild(U.el('p', 'table-card empty-state', 'No use cases have been logged yet.'));
        return;
      }
      var matches = L.filterUseCases(state.rows, state.filters);
      if (!matches.length) {
        updateFoot(0, 0);
        var box = U.el('div', 'table-card empty-state');
        U.append(box, [
          U.el('p', 'empty', 'No use cases match these filters.'),
          U.button('Clear filters', 'btn-secondary', function () { setFilters(NO_FILTERS); })
        ]);
        listBox.appendChild(box);
        return;
      }
      var shown = matches.slice(0, state.limit);
      listBox.appendChild(table(shown));
      updateFoot(shown.length, matches.length);
    }

    function setFilters(filters) {
      state.filters = {
        status: filters.status || '',
        departmentId: filters.departmentId || '',
        search: filters.search || ''
      };
      state.limit = pageSize;
      searchFilter.value = state.filters.search;
      statusFilter.value = state.filters.status;
      departmentFilter.value = state.filters.departmentId;
      render();
    }

    function readFilters() {
      setFilters({ status: statusFilter.value, departmentId: departmentFilter.value, search: searchFilter.value });
    }

    function showMore() {
      state.limit += pageSize;
      render();
    }

    function load() {
      state.loaded = false;
      updateFoot(0, 0);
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

    statusFilter.addEventListener('change', readFilters);
    departmentFilter.addEventListener('change', readFilters);
    searchFilter.addEventListener('input', readFilters);
    moreButton.addEventListener('click', showMore);

    var rowsReady = load();
    return {
      state: state,
      ready: Promise.all([rowsReady, rowsReady.then(loadDepartmentList)]),
      load: load,
      render: render,
      setFilters: setFilters,
      showMore: showMore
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
