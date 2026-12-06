import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type TaskStatus = 'todo' | 'done';

export interface Task {
  id: number;
  title: string;
  assignee: string;
  dueAt: string;
  status: TaskStatus;
  source: string;
  createdAt: string;
  completedAt: string | null;
}

export interface Summary {
  total: number;
  done: number;
  overdue: number;
  open: number;
  completionRate: number;
  byAssignee: { assignee: string; total: number; done: number }[];
}

const dataDir = process.env.DATA_DIR || './data';
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'opspilot.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    assignee TEXT NOT NULL DEFAULT '',
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    source TEXT NOT NULL DEFAULT 'web',
    created_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at);
`);

const insert = db.prepare(
  'INSERT INTO tasks (title, assignee, due_at, status, source, created_at) VALUES (@title, @assignee, @dueAt, @status, @source, @createdAt)'
);

export function createTask(input: {
  title: string;
  assignee?: string;
  dueAt?: string;
  source?: string;
}): Task {
  const title = input.title?.trim();
  if (!title) throw new Error('title is required');
  const requestedDue = input.dueAt ? new Date(input.dueAt) : null;
  const dueAt =
    requestedDue && !Number.isNaN(requestedDue.getTime()) ? requestedDue.toISOString() : defaultDueAt();
  const info = insert.run({
    title,
    assignee: input.assignee?.trim() || 'Unassigned',
    dueAt,
    status: 'todo',
    source: input.source || 'web',
    createdAt: new Date().toISOString()
  });
  return getTask(Number(info.lastInsertRowid))!;
}

export function getTask(id: number): Task | null {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapTask(row) : null;
}

export function listTasks(openOnly = false): Task[] {
  const sql = openOnly
    ? "SELECT * FROM tasks WHERE status = 'todo' ORDER BY due_at ASC, id ASC"
    : 'SELECT * FROM tasks ORDER BY due_at ASC, id ASC';
  return (db.prepare(sql).all() as Record<string, unknown>[]).map(mapTask);
}

export function completeTask(id: number): Task | null {
  db.prepare("UPDATE tasks SET status = 'done', completed_at = ? WHERE id = ? AND status = 'todo'").run(
    new Date().toISOString(),
    id
  );
  return getTask(id);
}

export function summary(): Summary {
  const all = listTasks(false);
  const now = Date.now();
  const done = all.filter((t) => t.status === 'done').length;
  const overdue = all.filter((t) => t.status === 'todo' && new Date(t.dueAt).getTime() < now).length;
  const open = all.filter((t) => t.status === 'todo').length;
  const byAssignee = new Map<string, { assignee: string; total: number; done: number }>();
  for (const t of all) {
    const key = t.assignee || 'Unassigned';
    const row = byAssignee.get(key) || { assignee: key, total: 0, done: 0 };
    row.total += 1;
    if (t.status === 'done') row.done += 1;
    byAssignee.set(key, row);
  }
  return {
    total: all.length,
    done,
    overdue,
    open,
    completionRate: all.length ? Math.round((done / all.length) * 100) : 0,
    byAssignee: [...byAssignee.values()].sort((a, b) => b.total - a.total)
  };
}

function mapTask(row: Record<string, unknown>): Task {
  return {
    id: Number(row.id),
    title: String(row.title),
    assignee: String(row.assignee || ''),
    dueAt: String(row.due_at),
    status: row.status === 'done' ? 'done' : 'todo',
    source: String(row.source || 'web'),
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null
  };
}

export function defaultDueAt(): string {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export function seedDemo(): void {
  if (process.env.SEED_DEMO !== 'true') return;
  const count = Number((db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n);
  if (count > 0) return;

  const at = (dayOffset: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  createTask({ title: "Deep clean — Wang's apartment", assignee: 'Alex', dueAt: at(0, 14), source: 'demo' });
  createTask({ title: "AC install — Li's office", assignee: 'Sam', dueAt: at(0, 16), source: 'demo' });
  createTask({ title: "Send quote — Chen's new flat", assignee: 'Alex', dueAt: at(1, 11), source: 'demo' });
  createTask({ title: 'Follow up last week’s customer', assignee: 'Sam', dueAt: at(-1, 10), source: 'demo' });
  const done = createTask({ title: 'Weekly team sync', assignee: 'Alex', dueAt: at(-1, 9), source: 'demo' });
  completeTask(done.id);
}

seedDemo();
