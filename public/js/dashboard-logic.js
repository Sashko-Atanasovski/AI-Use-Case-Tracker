// Pure dashboard calculations. No DOM access, so the test page can load this file on its own.
// Exposed as window.DashboardLogic (classic script, works from file:// too).
(function () {
  'use strict';

  var STATUSES = ['Idea', 'Testing', 'In use', 'Rejected'];
  var TOOLS = ['ChatGPT', 'Claude', 'Copilot', 'Gemini', 'Other'];
  var NO_DEPARTMENT = 'No department';

  // Removes float noise from sums, e.g. 0.1 + 0.2 -> 0.3.
  function roundSum(n) {
    return Math.round(n * 100) / 100;
  }

  function toHours(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? n : 0;
  }

  // 18.5 -> "18.5 h", 7 -> "7 h", 0.30000000000000004 -> "0.3 h"
  function formatHours(n) {
    var rounded = Math.round(toHours(n) * 10) / 10;
    return String(rounded) + ' h';
  }

  // A count from the database: a whole number of 0 or more.
  function toCount(value) {
    var n = Math.round(Number(value));
    return isFinite(n) && n > 0 ? n : 0;
  }

  // { name: hours } -> [{ department, hours }], above 0 only, highest first (ties by name).
  function departmentList(deptHours) {
    return Object.keys(deptHours)
      .map(function (name) { return { department: name, hours: roundSum(deptHours[name]) }; })
      .filter(function (d) { return d.hours > 0; })
      .sort(function (a, b) { return b.hours - a.hours || a.department.localeCompare(b.department); });
  }

  // { tool: count } -> [{ tool, count }]: known tools first, in their fixed order, then any others.
  function toolList(toolCounts) {
    var names = TOOLS.filter(function (t) { return toolCounts[t]; })
      .concat(Object.keys(toolCounts).filter(function (t) { return TOOLS.indexOf(t) === -1 && toolCounts[t]; }));
    return names.map(function (t) { return { tool: t, count: toolCounts[t] }; });
  }

  // 1, "person", "people" -> "1 person"; 3 -> "3 people"
  function plural(count, one, many) {
    return count + ' ' + (count === 1 ? one : many);
  }

  // rows: [{ status, ai_tool, department, hours, author }]
  // Returns the totals object the pages render. The database function dashboard_totals()
  // returns the same shape (see normalizeTotals).
  function computeTotals(rows) {
    rows = rows || [];

    var statusCounts = {};
    STATUSES.forEach(function (s) { statusCounts[s] = 0; });

    var toolCounts = {};
    var deptHours = {};
    var people = {};
    var departments = {};
    var inUseHours = 0;
    var inUseCount = 0;
    var allHours = 0;

    rows.forEach(function (row) {
      var hours = toHours(row.hours);
      allHours += hours;

      if (Object.prototype.hasOwnProperty.call(statusCounts, row.status)) {
        statusCounts[row.status] += 1;
      }

      if (row.ai_tool) {
        toolCounts[row.ai_tool] = (toolCounts[row.ai_tool] || 0) + 1;
      }

      if (row.author != null) people[row.author] = true;
      if (row.department) departments[row.department] = true;

      if (row.status === 'In use') {
        inUseCount += 1;
        inUseHours += hours;
        var dept = row.department || NO_DEPARTMENT;
        deptHours[dept] = (deptHours[dept] || 0) + hours;
      }
    });

    return {
      inUseHours: roundSum(inUseHours),
      inUseCount: inUseCount,
      allHours: roundSum(allHours),
      total: rows.length,
      people: Object.keys(people).length,
      departments: Object.keys(departments).length,
      byStatus: STATUSES.map(function (s) { return { status: s, count: statusCounts[s] }; }),
      byDepartment: departmentList(deptHours),
      byTool: toolList(toolCounts)
    };
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  // The JSON from the database function dashboard_totals() -> exactly the computeTotals shape,
  // with the same rules (all four statuses, departments above 0 sorted, tools in order), so the
  // cards never depend on how the database ordered or typed things. Throws on anything that is
  // not a totals object, so the page shows its error state instead of zeros.
  function normalizeTotals(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('The dashboard totals have an unexpected format.');
    }

    var statusCounts = {};
    STATUSES.forEach(function (s) { statusCounts[s] = 0; });
    asArray(raw.byStatus).forEach(function (item) {
      if (item && Object.prototype.hasOwnProperty.call(statusCounts, item.status)) {
        statusCounts[item.status] = toCount(item.count);
      }
    });

    var deptHours = {};
    asArray(raw.byDepartment).forEach(function (item) {
      if (item && item.department) {
        var name = String(item.department);
        deptHours[name] = (deptHours[name] || 0) + toHours(item.hours);
      }
    });

    var toolCounts = {};
    asArray(raw.byTool).forEach(function (item) {
      if (item && item.tool) {
        var tool = String(item.tool);
        toolCounts[tool] = (toolCounts[tool] || 0) + toCount(item.count);
      }
    });

    return {
      inUseHours: roundSum(toHours(raw.inUseHours)),
      inUseCount: toCount(raw.inUseCount),
      allHours: roundSum(toHours(raw.allHours)),
      total: toCount(raw.total),
      people: toCount(raw.people),
      departments: toCount(raw.departments),
      byStatus: STATUSES.map(function (s) { return { status: s, count: statusCounts[s] }; }),
      byDepartment: departmentList(deptHours),
      byTool: toolList(toolCounts)
    };
  }

  // Adds widthPercent relative to the highest value (the top department gets 100).
  function departmentBars(byDepartment) {
    var list = byDepartment || [];
    var max = list.reduce(function (m, d) { return Math.max(m, d.hours); }, 0);
    return list.map(function (d) {
      return {
        department: d.department,
        hours: d.hours,
        widthPercent: max > 0 ? Math.round((d.hours / max) * 100) : 0
      };
    });
  }

  // Groups tools with the same count on one line, highest first. Ranks are 1, 2, 3, ... per group.
  function rankTools(byTool) {
    var sorted = (byTool || []).slice().sort(function (a, b) { return b.count - a.count; });
    var groups = [];
    sorted.forEach(function (item) {
      var last = groups[groups.length - 1];
      if (last && last.count === item.count) {
        last.tools.push(item.tool);
      } else {
        groups.push({ count: item.count, tools: [item.tool] });
      }
    });
    return groups.map(function (g, i) {
      return {
        rank: i + 1,
        tools: g.tools,
        count: g.count,
        label: g.tools.join(', '),
        countLabel: g.tools.length > 1 ? g.count + ' each' : String(g.count)
      };
    });
  }

  window.DashboardLogic = {
    STATUSES: STATUSES,
    TOOLS: TOOLS,
    NO_DEPARTMENT: NO_DEPARTMENT,
    formatHours: formatHours,
    plural: plural,
    computeTotals: computeTotals,
    normalizeTotals: normalizeTotals,
    departmentBars: departmentBars,
    rankTools: rankTools
  };
})();
