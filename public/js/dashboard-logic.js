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

  // 1, "person", "people" -> "1 person"; 3 -> "3 people"
  function plural(count, one, many) {
    return count + ' ' + (count === 1 ? one : many);
  }

  // rows: [{ status, ai_tool, department, hours, author }]
  // Returns the totals object the page renders. A future database function can return this same shape.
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

    var byDepartment = Object.keys(deptHours)
      .map(function (name) { return { department: name, hours: roundSum(deptHours[name]) }; })
      .filter(function (d) { return d.hours > 0; })
      .sort(function (a, b) { return b.hours - a.hours || a.department.localeCompare(b.department); });

    // Known tools first, in their fixed order, then any unexpected values.
    var toolNames = TOOLS.filter(function (t) { return toolCounts[t]; })
      .concat(Object.keys(toolCounts).filter(function (t) { return TOOLS.indexOf(t) === -1; }));

    return {
      inUseHours: roundSum(inUseHours),
      inUseCount: inUseCount,
      allHours: roundSum(allHours),
      total: rows.length,
      people: Object.keys(people).length,
      departments: Object.keys(departments).length,
      byStatus: STATUSES.map(function (s) { return { status: s, count: statusCounts[s] }; }),
      byDepartment: byDepartment,
      byTool: toolNames.map(function (t) { return { tool: t, count: toolCounts[t] }; })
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
    departmentBars: departmentBars,
    rankTools: rankTools
  };
})();
