// Creates the tables. Run with: npm run migrate
import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../db';

async function main(): Promise<void> {
  // Works from src/scripts (tsx) and from dist/scripts (compiled): both are two levels below the project root.
  const schemaPath = path.resolve(__dirname, '..', '..', 'sql', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('Database schema is up to date.');
}

main()
  .catch((err: unknown) => {
    console.error('Migration failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
