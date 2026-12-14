-- public-dashboard-real-data: totals for the public dashboard and the manager Team dashboard.
-- Spec: _spec/public-dashboard-real-data.md
--
-- Logged-out visitors cannot read use_cases or profiles (RLS and table grants stay unchanged).
-- This function runs with the rights of its owner (security definer) and returns ONLY totals:
-- no rows, ids, titles, problems, names, emails or manager comments.
--
-- The JSON has the same shape as DashboardLogic.computeTotals in public/js/dashboard-logic.js:
--   inUseHours, inUseCount, allHours, total, people, departments,
--   byStatus     [{status, count}]     all four statuses, fixed order, 0 when empty
--   byDepartment [{department, hours}] In use hours per department, above 0, highest first
--   byTool       [{tool, count}]       all statuses, fixed tool order

create or replace function public.dashboard_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'inUseHours',  coalesce(round(sum(uc.hours_saved_per_week) filter (where uc.status = 'In use'), 2), 0),
    'inUseCount',  count(*) filter (where uc.status = 'In use'),
    'allHours',    coalesce(round(sum(uc.hours_saved_per_week), 2), 0),
    'total',       count(*),
    'people',      count(distinct uc.user_id),
    'departments', count(distinct uc.department_id),

    'byStatus', (
      select jsonb_agg(jsonb_build_object('status', s.status, 'count', coalesce(c.n, 0)) order by s.pos)
      from unnest(array['Idea', 'Testing', 'In use', 'Rejected']) with ordinality as s(status, pos)
      left join (
        select status, count(*) as n from public.use_cases group by status
      ) c on c.status = s.status
    ),

    'byDepartment', coalesce((
      select jsonb_agg(jsonb_build_object('department', x.name, 'hours', x.hours) order by x.hours desc, x.name)
      from (
        select d.name, round(sum(u.hours_saved_per_week), 2) as hours
        from public.use_cases u
        join public.departments d on d.id = u.department_id
        where u.status = 'In use'
        group by d.name
        having sum(u.hours_saved_per_week) > 0
      ) x
    ), '[]'::jsonb),

    'byTool', coalesce((
      select jsonb_agg(jsonb_build_object('tool', t.ai_tool, 'count', t.n)
                       order by array_position(array['ChatGPT', 'Claude', 'Copilot', 'Gemini', 'Other'], t.ai_tool), t.ai_tool)
      from (
        select ai_tool, count(*) as n from public.use_cases group by ai_tool
      ) t
    ), '[]'::jsonb)
  )
  from public.use_cases uc;
$$;

-- Only the API roles may call it. Logged-out visitors (anon) need it for the public dashboard.
revoke execute on function public.dashboard_totals() from public;
grant execute on function public.dashboard_totals() to anon, authenticated;
