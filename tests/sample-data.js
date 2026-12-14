// TEST FIXTURE ONLY (moved here from public/js when the dashboards switched to real data).
// 14 anonymous use cases that reproduce the approved mock-up numbers; the browser tests use them.
// Rows hold no title, problem, author name or manager comment: the Dashboard shows totals only.
window.SAMPLE_USE_CASES = [
  { status: 'In use',   ai_tool: 'ChatGPT', department: 'Customer Support', hours: 4,   author: 'p1' },
  { status: 'In use',   ai_tool: 'Claude',  department: 'Customer Support', hours: 3,   author: 'p2' },
  { status: 'In use',   ai_tool: 'Copilot', department: 'Engineering',      hours: 6.5, author: 'p3' },
  { status: 'In use',   ai_tool: 'ChatGPT', department: 'Marketing',        hours: 3,   author: 'p4' },
  { status: 'In use',   ai_tool: 'Claude',  department: 'Finance',          hours: 2,   author: 'p5' },
  { status: 'Testing',  ai_tool: 'Copilot', department: 'Engineering',      hours: 2,   author: 'p3' },
  { status: 'Testing',  ai_tool: 'ChatGPT', department: 'Marketing',        hours: 2.5, author: 'p4' },
  { status: 'Testing',  ai_tool: 'Claude',  department: 'Customer Support', hours: 3,   author: 'p1' },
  { status: 'Idea',     ai_tool: 'ChatGPT', department: 'Finance',          hours: 1,   author: 'p6' },
  { status: 'Idea',     ai_tool: 'Gemini',  department: 'Engineering',      hours: 1.5, author: 'p3' },
  { status: 'Idea',     ai_tool: 'Claude',  department: 'Marketing',        hours: 1,   author: 'p6' },
  { status: 'Idea',     ai_tool: 'Copilot', department: 'Customer Support', hours: 0,   author: 'p2' },
  { status: 'Rejected', ai_tool: 'ChatGPT', department: 'Finance',          hours: 1.5, author: 'p5' },
  { status: 'Rejected', ai_tool: 'Other',   department: 'Engineering',      hours: 1,   author: 'p6' }
];
