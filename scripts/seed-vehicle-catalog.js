import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databaseDir = path.join(root, 'database');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 1,
  connectionTimeoutMillis: 10000
});

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Set it in the server environment; never commit database credentials.');
  process.exit(1);
}

const migrationsDir = path.join(databaseDir, 'migrations');
try {
  const { readdir } = await import('node:fs/promises');
  const migrationFiles = (await readdir(migrationsDir))
    .filter(name => /^\d+_.*\.sql$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const files = [
    path.join(databaseDir, 'schema.sql'),
    ...migrationFiles.map(name => path.join(migrationsDir, name)),
    path.join(databaseDir, 'seed_vehicle_catalog.sql')
  ];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const file of files) {
      const sql = await readFile(file, 'utf8');
      await client.query(sql);
      console.log('Applied:', path.relative(root, file));
    }
    await client.query('COMMIT');
    const result = await client.query(
      "SELECT COUNT(*)::int AS models, COUNT(*) FILTER (WHERE category IN ('bike','scooter'))::int AS two_wheelers FROM vehicle_models WHERE is_active=true"
    );
    console.log('Active catalogue rows:', result.rows[0].models);
    console.log('Active two-wheeler rows:', result.rows[0].two_wheelers);
    console.log('Prices and photos are not fabricated or auto-verified by this seed.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Catalogue database setup failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
