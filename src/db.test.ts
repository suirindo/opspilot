import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opspilot-test-'));
process.env.DATA_DIR = tmp;
process.env.SEED_DEMO = 'false';

const { createTask, listTasks, completeTask, summary } = await import('./db.js');

test('creates a task and lists it', () => {
  const task = createTask({ title: 'Test task', assignee: 'Alex', dueAt: '2030-01-01T10:00:00.000Z' });
  assert.equal(task.title, 'Test task');
  assert.equal(task.status, 'todo');
  assert.ok(listTasks().some((t) => t.id === task.id));
});

test('completes a task and updates summary', () => {
  const task = createTask({ title: 'Complete me', assignee: 'Sam', dueAt: '2030-01-01T10:00:00.000Z' });
  const done = completeTask(task.id);
  assert.equal(done?.status, 'done');
  const s = summary();
  assert.ok(s.done >= 1);
  assert.ok(s.total >= s.done);
});
