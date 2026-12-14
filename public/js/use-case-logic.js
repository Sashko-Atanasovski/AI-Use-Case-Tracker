// Pure rules for use cases: form validation, image checks, the review lock, sorting,
// filtering and mapping rows for the dashboard. No DOM, no network.
// Exposed as window.UseCaseLogic. The database enforces the same rules on its own.
(function () {
  'use strict';

  var D = window.DashboardLogic || {};

  var STATUSES = D.STATUSES || ['Idea', 'Testing', 'In use', 'Rejected'];
  var TOOLS = D.TOOLS || ['ChatGPT', 'Claude', 'Copilot', 'Gemini', 'Other'];

  var MAX_TITLE = 150;
  var MAX_PROBLEM = 2000;
  var MAX_HOURS = 168;      // database check: 0..168
  var MAX_COMMENT = 500;    // database check on manager_comment
  var MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  var BUCKET = 'use-case-images';

  // Allowed image types and the file extension used in the Storage path.
  var IMAGE_TYPES = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif'
  };

  function text(value) {
    return String(value == null ? '' : value);
  }

  function isBlank(value) {
    return text(value).trim() === '';
  }

  // '2.5' -> 2.5, '' / 'abc' -> NaN. Accepts a comma as the decimal mark too.
  function parseHours(value) {
    var s = text(value).trim().replace(',', '.');
    if (s === '') return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  // values: { title, problem, aiTool, departmentId, hours }
  // Returns { field: message } for each problem; {} means valid.
  function validateUseCase(values) {
    values = values || {};
    var errors = {};

    var title = text(values.title).trim();
    if (!title) errors.title = 'Enter a title.';
    else if (title.length > MAX_TITLE) errors.title = 'Keep the title to ' + MAX_TITLE + ' characters or fewer.';

    var problem = text(values.problem).trim();
    if (!problem) errors.problem = 'Describe the problem it solves.';
    else if (problem.length > MAX_PROBLEM) errors.problem = 'Keep this to ' + MAX_PROBLEM + ' characters or fewer.';

    if (TOOLS.indexOf(values.aiTool) === -1) errors.aiTool = 'Choose the AI tool you used.';
    if (isBlank(values.departmentId)) errors.departmentId = 'Choose a department.';

    var hours = parseHours(values.hours);
    if (isBlank(values.hours)) errors.hours = 'Enter the hours saved per week (0 or more).';
    else if (isNaN(hours)) errors.hours = 'Enter a number, like 2 or 1.5.';
    else if (hours < 0) errors.hours = 'Hours can’t be negative.';
    else if (hours > MAX_HOURS) errors.hours = 'A week has only ' + MAX_HOURS + ' hours.';

    return errors;
  }

  // The columns sent to the database. Never status or manager_comment.
  function toUseCaseColumns(values) {
    return {
      title: text(values.title).trim(),
      problem: text(values.problem).trim(),
      ai_tool: values.aiTool,
      department_id: values.departmentId,
      hours_saved_per_week: parseHours(values.hours)
    };
  }

  // Returns an error message, or null when the file is fine (or there is no file).
  function validateImage(file) {
    if (!file) return null;
    if (!IMAGE_TYPES[file.type]) return 'Choose a JPEG, PNG, WebP or GIF image.';
    if (!file.size) return 'This file is empty. Choose another image.';
    if (file.size > MAX_IMAGE_BYTES) return 'The image is too large. The limit is 5 MB.';
    return null;
  }

  // Blank comments are stored as null.
  function cleanComment(value) {
    var t = text(value).trim();
    return t === '' ? null : t;
  }

  function validateComment(value) {
    var c = cleanComment(value);
    return c && c.length > MAX_COMMENT ? 'Keep the comment to ' + MAX_COMMENT + ' characters or fewer.' : null;
  }

  // Same rule as the RLS policies: reviewed once the status left Idea or a comment exists.
  function isReviewed(row) {
    if (!row) return false;
    return row.status !== 'Idea' || row.manager_comment != null;
  }

  function time(value) {
    var t = Date.parse(value);
    return isNaN(t) ? 0 : t;
  }

  function sortNewestFirst(rows) {
    return (rows || []).slice().sort(function (a, b) { return time(b.created_at) - time(a.created_at); });
  }

  // filters: { status, departmentId, search }; '' (or missing) means All.
  // search matches the title or the author's name, ignoring case.
  function filterUseCases(rows, filters) {
    filters = filters || {};
    var status = filters.status || '';
    var departmentId = filters.departmentId || '';
    var search = text(filters.search).trim().toLowerCase();
    return (rows || []).filter(function (row) {
      if (status && row.status !== status) return false;
      if (departmentId && row.department_id !== departmentId) return false;
      if (!search) return true;
      return (text(row.title) + ' ' + authorName(row)).toLowerCase().indexOf(search) !== -1;
    });
  }

  // The four numbers above the employee's list.
  function summary(rows) {
    var s = { inUseHours: 0, total: 0, waiting: 0, inUse: 0 };
    (rows || []).forEach(function (row) {
      s.total += 1;
      if (row.status === 'In use') {
        s.inUse += 1;
        var h = Number(row.hours_saved_per_week);
        if (isFinite(h) && h > 0) s.inUseHours += h;
      } else if (row.status === 'Idea' || row.status === 'Testing') {
        s.waiting += 1;
      }
    });
    s.inUseHours = Math.round(s.inUseHours * 100) / 100;
    return s;
  }

  // {user_id}/{use_case_id}/{timestamp}.{ext}: the folder the Storage policies check.
  function imagePath(userId, useCaseId, file, now) {
    var ext = IMAGE_TYPES[file && file.type] || 'img';
    return userId + '/' + useCaseId + '/' + (now || Date.now()) + '.' + ext;
  }

  // Embedded rows come back as an object (or, rarely, a one-item array).
  function embedded(value) {
    return Array.isArray(value) ? value[0] || null : value || null;
  }

  function departmentName(row) {
    var d = embedded(row && row.department);
    return d && d.name ? d.name : null;
  }

  function authorName(row) {
    var a = embedded(row && row.author);
    return a && a.full_name ? String(a.full_name).trim() : '';
  }

  // Database rows -> the input DashboardLogic.computeTotals expects.
  function toDashboardRows(rows) {
    return (rows || []).map(function (row) {
      return {
        status: row.status,
        ai_tool: row.ai_tool,
        department: departmentName(row),
        hours: Number(row.hours_saved_per_week),
        author: row.user_id
      };
    });
  }

  // '2026-12-14T09:30:00+00:00' -> '14 Dec 2026'
  function formatDate(value) {
    var t = Date.parse(value);
    if (isNaN(t)) return '';
    return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  window.UseCaseLogic = {
    STATUSES: STATUSES,
    TOOLS: TOOLS,
    MAX_TITLE: MAX_TITLE,
    MAX_PROBLEM: MAX_PROBLEM,
    MAX_HOURS: MAX_HOURS,
    MAX_COMMENT: MAX_COMMENT,
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    IMAGE_TYPES: IMAGE_TYPES,
    BUCKET: BUCKET,
    parseHours: parseHours,
    validateUseCase: validateUseCase,
    toUseCaseColumns: toUseCaseColumns,
    validateImage: validateImage,
    cleanComment: cleanComment,
    validateComment: validateComment,
    isReviewed: isReviewed,
    sortNewestFirst: sortNewestFirst,
    filterUseCases: filterUseCases,
    summary: summary,
    imagePath: imagePath,
    departmentName: departmentName,
    authorName: authorName,
    toDashboardRows: toDashboardRows,
    formatDate: formatDate
  };
})();
