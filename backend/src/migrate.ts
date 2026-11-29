import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
export async function migrate() {
  const cx = await pool.getConnection();
  try {
    const [lock]: any = await cx.query("SELECT GET_LOCK('menerimainfo_migrations',30) AS acquired");
    if (!lock[0].acquired) throw new Error('Migration lock tidak tersedia');
    await cx.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(191) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)',
    );
    const dir = fileURLToPath(new URL('../migrations/', import.meta.url));
    for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) {
      const [exists]: any = await cx.execute('SELECT name FROM schema_migrations WHERE name=?', [
        name,
      ]);
      if (exists.length) continue;
      for (const sql of (await readFile(`${dir}/${name}`, 'utf8'))
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean))
        await cx.query(sql);
      await cx.execute('INSERT INTO schema_migrations(name) VALUES (?)', [name]);
    }
  } finally {
    await cx.query("SELECT RELEASE_LOCK('menerimainfo_migrations')");
    cx.release();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await migrate();
  await pool.end();
  console.log('Migrasi selesai');
}
