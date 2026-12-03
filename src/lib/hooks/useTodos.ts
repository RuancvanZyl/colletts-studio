import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { useLiveRefresh } from '../liveRefresh';

export type TodoPriority = 'high' | 'normal' | 'low' | 'hidden';
export interface TodoMeta { priority: TodoPriority; position: number }
export interface TodoItem { id: string; title: string; note: string | null; assignedTo: string | null; assignedName: string | null; dueDate: string | null; doneAt: string | null; createdAt: string }
export interface StaffPerson { id: string; name: string }

/**
 * The to-do list's order and priority (set by management), and the to-dos management wrote down themselves.
 * `ready` is false until the to-do list SQL has been run: the list still works, it just cannot be prioritised yet.
 */
export function useTodos() {
  const [priorities, setPriorities] = useState<Record<string, TodoMeta>>({});
  const [items, setItems] = useState<TodoItem[]>([]);
  const [staff, setStaff] = useState<StaffPerson[]>([]);
  const [ready, setReady] = useState(false);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    const db = supabase as any;
    const p = await db.from('todo_priorities').select('key, priority, position');
    if (p.error) { setReady(false); loadedOnce.current = true; return; }
    const map: Record<string, TodoMeta> = {};
    for (const r of p.data ?? []) map[r.key] = { priority: r.priority, position: r.position };
    setPriorities(map);
    const t = await db.from('todo_items').select('id, title, note, assigned_to, due_date, done_at, created_at, who:assigned_to(full_name)').order('created_at');
    setItems((t.data ?? []).map((r: any) => ({ id: r.id, title: r.title, note: r.note, assignedTo: r.assigned_to, assignedName: r.who?.full_name ?? null, dueDate: r.due_date, doneAt: r.done_at, createdAt: r.created_at })));
    setReady(true); loadedOnce.current = true;
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['todo_priorities', 'todo_items'], load, 600);
  useEffect(() => {
    (async () => {
      const { data } = await (supabase as any).from('staff_profiles').select('id, full_name').eq('is_active', true).order('full_name');
      setStaff((data ?? []).map((s: any) => ({ id: s.id, name: s.full_name })));
    })();
  }, []);

  /** save the whole list in the order shown; `list` is [{ key, priority }] */
  async function saveOrder(list: { key: string; priority: TodoPriority }[]): Promise<string | null> {
    setPriorities(prev => { const next = { ...prev }; list.forEach((x, i) => { next[x.key] = { priority: x.priority, position: (i + 1) * 10 }; }); return next; });   // shown at once
    const { error } = await (supabase as any).rpc('staff_save_todo_order', { p_items: list });
    if (error) { load(); return error.message as string; }
    return null;
  }
  async function addItem(v: { title: string; note: string; priority: 'high' | 'normal' | 'low'; assigned: string | null; due: string | null }): Promise<string | null> {
    const { error } = await (supabase as any).rpc('staff_add_todo', { p_title: v.title, p_note: v.note || null, p_priority: v.priority, p_assigned: v.assigned, p_due: v.due });
    if (error) return error.message as string;
    await load(); return null;
  }
  async function finishItem(id: string): Promise<string | null> {
    const { error } = await (supabase as any).rpc('staff_finish_todo', { p_id: id });
    if (error) return error.message as string;
    await load(); return null;
  }
  async function reopenItem(id: string): Promise<string | null> {
    const { error } = await (supabase as any).rpc('staff_reopen_todo', { p_id: id });
    if (error) return error.message as string;
    await load(); return null;
  }

  return { priorities, items, staff, ready, saveOrder, addItem, finishItem, reopenItem, reload: load };
}
