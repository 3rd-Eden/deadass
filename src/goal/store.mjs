import { DatabaseSync } from 'node:sqlite';
import { lstat, mkdir, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';

/** Apply a lifecycle event and its child-agent routing under the same SQLite write lock. */
export async function transaction(dataDir, sessionId, change, event = {}) {
  if (!dataDir || !sessionId?.trim()) throw new Error('Data directory and session ID are required');
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const path = join(dataDir, 'goals.sqlite');
  const file = await open(path, constants.O_CREAT | constants.O_RDWR | (constants.O_NOFOLLOW ?? 0), 0o600);
  try {
    await file.chmod(0o600);
  } finally {
    await file.close();
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=10000; BEGIN IMMEDIATE');
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > 3) throw new Error('Unsupported goal database version');
    if (version < 3) db.exec(`
      CREATE TABLE IF NOT EXISTS goals (session_id TEXT PRIMARY KEY, record TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS children (child TEXT PRIMARY KEY, root TEXT NOT NULL, owner TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS children_root ON children(root);
      CREATE TABLE IF NOT EXISTS attempts (
        source TEXT, request TEXT, attempt INTEGER, root TEXT, owner TEXT, started INTEGER,
        PRIMARY KEY(source,request,attempt));
      CREATE INDEX IF NOT EXISTS attempts_started ON attempts(started);
      PRAGMA user_version=3;`);
    const child = db.prepare('SELECT * FROM children WHERE child=?');
    const model = event.type === 'model_request_start' || event.type === 'model_request_finish';
    const source = event.agentId || sessionId;
    const key = [source, event.request_id, event.attempt_number];
    const flight = model && event.request_id && event.attempt_number ?
      db.prepare('SELECT * FROM attempts WHERE source=? AND request=? AND attempt=?').get(...key) : null;
    const route = child.get(sessionId) ?? (model && event.agentId ? child.get(event.agentId) : null);
    const root = flight?.root ?? route?.root ?? sessionId;
    const row = db.prepare('SELECT record FROM goals WHERE session_id=?').get(root);
    const current = row ? JSON.parse(row.record) : null;
    if (model && event.request_id && event.attempt_number) {
      if (event.type === 'model_request_start' && current?.status === 'active') {
        db.prepare('DELETE FROM attempts WHERE started < ?').run(Date.now() - 86400000);
        db.prepare('INSERT OR IGNORE INTO attempts VALUES(?,?,?,?,?,?)')
          .run(...key, root, current.goalId, Date.now());
      }
      // Retain a short-lived ownership record so duplicate late results cannot charge a replacement.
      if (flight && current?.goalId !== flight.owner) {
        db.exec('COMMIT');
        return { goal: null, directive: null };
      }
    }
    const lifecycle = event.type === 'child_start' || event.type === 'child_stop';
    if (route && (current?.goalId !== route.owner || (!model && !lifecycle))) {
      db.exec('COMMIT');
      return { goal: null, directive: null };
    }
    if (lifecycle && event.agentId && event.agentId !== root) {
      if (event.type === 'child_start' && current?.status === 'active')
        db.prepare('INSERT OR IGNORE INTO children VALUES(?,?,?)').run(event.agentId, root, current.goalId);
      if (event.type === 'child_stop')
        db.prepare('DELETE FROM children WHERE child=? AND root=?').run(event.agentId, root);
    }
    const result = change(current, route?.child ?? (flight && root !== source ? source : undefined));
    if (!result.goal || current?.goalId !== result.goal.goalId)
      db.prepare('DELETE FROM children WHERE root=?').run(root);
    if (result.goal === null) {
      if (row) db.prepare('DELETE FROM goals WHERE session_id=?').run(root);
    } else {
      const data = JSON.stringify(result.goal);
      if (data !== row?.record)
        db.prepare('INSERT INTO goals VALUES (?,?) ON CONFLICT(session_id) DO UPDATE SET record=excluded.record')
          .run(root, data);
    }
    db.exec('COMMIT');
    return result;
  } finally {
    db.close();
  }
}

/** Read session metadata from an existing goal store without opening a write transaction. */
export async function listSessions(dataDir) {
  const path = join(dataDir, 'goals.sqlite');
  const file = await lstat(path).catch(function missingStore(error) {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!file?.isFile() || !file.size) return [];
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db.prepare(`
      SELECT session_id AS sessionId, ? AS dataDir,
             json_extract(record, '$.status') AS status,
             json_extract(record, '$.updatedAt') AS updatedAt
      FROM goals
    `).all(dataDir);
  } finally {
    db.close();
  }
}
