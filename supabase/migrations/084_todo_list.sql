-- 084: the Today screen is a to-do list that management can prioritise.
--  * todo_priorities: management's order and priority (high, normal, low, hidden for now) for every to-do. The to-dos that the app works out by
--    itself (a hunter needs a quote, animals have arrived ...) are kept here by their name; to-dos management adds are kept by 'item:<id>'.
--  * todo_items: to-dos management writes down themselves, with a person and a due date, ticked off when done.
-- Everybody on the staff sees the list; only an admin or studio manager changes it. Every change is in the history.
-- Safe to run more than once.

create table if not exists todo_priorities (
  key         text primary key,
  priority    text not null default 'normal' check (priority in ('high', 'normal', 'low', 'hidden')),
  position    int not null default 1000,
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);
create table if not exists todo_items (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) > 0),
  note        text,
  assigned_to uuid references staff_profiles(id) on delete set null,
  due_date    date,
  done_at     timestamptz,
  done_by     uuid,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
alter table todo_priorities enable row level security;
alter table todo_items enable row level security;
drop policy if exists "staff_read_todo_priorities" on todo_priorities;
create policy "staff_read_todo_priorities" on todo_priorities for select to authenticated using (exists (select 1 from staff_profiles where id = auth.uid() and is_active));
drop policy if exists "staff_read_todo_items" on todo_items;
create policy "staff_read_todo_items" on todo_items for select to authenticated using (exists (select 1 from staff_profiles where id = auth.uid() and is_active));
drop trigger if exists trg_audit on todo_priorities;
create trigger trg_audit after insert or update or delete on todo_priorities for each row execute function public._audit_row();
drop trigger if exists trg_audit on todo_items;
create trigger trg_audit after insert or update or delete on todo_items for each row execute function public._audit_row();

create or replace function public._is_todo_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_profiles where id = auth.uid() and is_active and role in ('admin', 'studio_manager'))
$$;
revoke all on function public._is_todo_manager() from public, anon;
grant execute on function public._is_todo_manager() to authenticated;

-- save the order and priority of the whole list: p_items = [{ "key": "...", "priority": "high" }, ...] in the order shown
create or replace function public.staff_save_todo_order(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare e jsonb; i int := 0;
begin
  if not public._is_todo_manager() then raise exception 'Only management can change the order of the to-do list'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Send the list as a list'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    if coalesce(e->>'key', '') = '' then raise exception 'Every to-do needs a name'; end if;
    if coalesce(e->>'priority', 'normal') not in ('high', 'normal', 'low', 'hidden') then raise exception 'That priority does not exist'; end if;
    i := i + 1;
    insert into todo_priorities (key, priority, position, updated_by, updated_at)
    values (e->>'key', coalesce(e->>'priority', 'normal'), i * 10, auth.uid(), now())
    on conflict (key) do update set priority = excluded.priority, position = excluded.position, updated_by = auth.uid(), updated_at = now();
  end loop;
end;
$$;
revoke all on function public.staff_save_todo_order(jsonb) from public, anon;
grant execute on function public.staff_save_todo_order(jsonb) to authenticated;

create or replace function public.staff_add_todo(p_title text, p_note text default null, p_priority text default 'normal', p_assigned uuid default null, p_due date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_pos int;
begin
  if not public._is_todo_manager() then raise exception 'Only management can add to the to-do list'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Write what needs doing'; end if;
  if coalesce(p_priority, 'normal') not in ('high', 'normal', 'low') then raise exception 'That priority does not exist'; end if;
  insert into todo_items (title, note, assigned_to, due_date, created_by) values (trim(p_title), nullif(trim(coalesce(p_note, '')), ''), p_assigned, p_due, auth.uid()) returning id into v_id;
  select coalesce(min(position), 10) - 10 into v_pos from todo_priorities;      -- a new to-do goes to the top of its group
  insert into todo_priorities (key, priority, position, updated_by) values ('item:' || v_id, coalesce(p_priority, 'normal'), v_pos, auth.uid());
  return v_id;
end;
$$;
revoke all on function public.staff_add_todo(text, text, text, uuid, date) from public, anon;
grant execute on function public.staff_add_todo(text, text, text, uuid, date) to authenticated;

create or replace function public.staff_finish_todo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from todo_items where id = p_id;
  if not found then raise exception 'That to-do does not exist'; end if;
  if not (public._is_todo_manager() or coalesce(t.assigned_to = auth.uid(), false)) then raise exception 'Only the person it is for, or management, can tick this off'; end if;
  update todo_items set done_at = now(), done_by = auth.uid() where id = p_id and done_at is null;
end;
$$;
revoke all on function public.staff_finish_todo(uuid) from public, anon;
grant execute on function public.staff_finish_todo(uuid) to authenticated;

create or replace function public.staff_reopen_todo(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public._is_todo_manager() then raise exception 'Only management can put a to-do back on the list'; end if;
  update todo_items set done_at = null, done_by = null where id = p_id;
end;
$$;
revoke all on function public.staff_reopen_todo(uuid) from public, anon;
grant execute on function public.staff_reopen_todo(uuid) to authenticated;

do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['todo_priorities', 'todo_items'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

select to_regclass('public.todo_priorities') is not null and to_regclass('public.todo_items') is not null and exists (select 1 from pg_proc where proname = 'staff_save_todo_order') as todo_list_ready;
