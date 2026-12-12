const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { Pool } = require('pg');

async function main() {
  const [region, endpoint, secretArn] = process.argv.slice(2);
  const { username, password } = JSON.parse(execFileSync('aws', [
    'secretsmanager', 'get-secret-value', '--region', region,
    '--secret-id', secretArn, '--query', 'SecretString', '--output', 'text',
  ], { encoding: 'utf8' }));
  const connectionString = `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${endpoint}:5432/cheq`;
  const pool = new Pool({
    connectionString,
    ssl: { ca: readFileSync(process.env.RDS_CA_FILE, 'utf8'), rejectUnauthorized: true },
    connectionTimeoutMillis: 5000,
  });
  try {
    await pool.query('SELECT id FROM public.tasks LIMIT 0');
  } finally {
    await pool.end();
  }
  process.env.DATABASE_URL = connectionString;
  require('../dist/main');
}

main().catch(error => {
  console.error('API startup failed before listening:', error.name, error.code ?? '');
  process.exitCode = 1;
});
