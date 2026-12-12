const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Pool } = require('pg');
const { createApp } = require('../dist/create-app');

const [region, endpoint, adminSecretArn, apiSecretArn] = process.argv.slice(2);
const caFile = process.env.RDS_CA_FILE;

function readSecret(arn) {
  return JSON.parse(execFileSync('aws', [
    'secretsmanager', 'get-secret-value', '--region', region,
    '--secret-id', arn, '--query', 'SecretString', '--output', 'text',
  ], { encoding: 'utf8' }));
}

function databaseUrl({ username, password }) {
  return `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${endpoint}:5432/cheq`;
}

function createPool(connectionString) {
  return new Pool({
    connectionString,
    ssl: { ca: readFileSync(caFile, 'utf8'), rejectUnauthorized: true },
    connectionTimeoutMillis: 5000,
  });
}

async function provisionRole(adminUrl, password) {
  const pool = createPool(adminUrl);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(readFileSync(join(__dirname, '001_create_tasks.sql'), 'utf8'));
    const existing = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'cheq_api'");
    const verb = existing.rowCount ? 'ALTER' : 'CREATE';
    const { rows } = await client.query(
      "SELECT format('%s ROLE cheq_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', $1::text, $2::text) AS ddl",
      [verb, password],
    );
    await client.query(rows[0].ddl);
    await client.query('GRANT CONNECT ON DATABASE cheq TO cheq_api');
    await client.query('GRANT USAGE ON SCHEMA public TO cheq_api');
    await client.query('REVOKE ALL ON TABLE public.tasks FROM cheq_api');
    await client.query('GRANT SELECT, INSERT ON TABLE public.tasks TO cheq_api');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function verifyRole(apiUrl) {
  const pool = createPool(apiUrl);
  try {
    const { rows } = await pool.query('SELECT current_user AS username');
    assert.equal(rows[0].username, 'cheq_api');
    await assert.rejects(pool.query('DELETE FROM public.tasks WHERE false'), { code: '42501' });
    const privilege = await pool.query("SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS allowed");
    assert.equal(privilege.rows[0].allowed, false);
  } finally {
    await pool.end();
  }

  process.env.DATABASE_URL = apiUrl;
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const title = `Restricted RDS role smoke test ${new Date().toISOString()}`;
    const created = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    assert.equal(created.status, 201);
    const task = await created.json();
    assert.equal(task.title, title);
    const listed = await fetch(url + '/tasks');
    assert.equal(listed.status, 200);
    const tasks = await listed.json();
    assert.deepEqual(tasks.find(item => item.id === task.id), task);
    console.log(`rds-role-smoke-ok role=cheq_api task_id=${task.id} delete=denied schema_create=denied`);
  } finally {
    await app.close();
  }
}

async function main() {
  if (!region || !endpoint || !adminSecretArn || !apiSecretArn || !caFile) {
    throw new Error('Expected region, endpoint, admin secret ARN, API secret ARN and RDS_CA_FILE');
  }
  const apiSecret = readSecret(apiSecretArn);
  assert.equal(apiSecret.username, 'cheq_api');
  await provisionRole(databaseUrl(readSecret(adminSecretArn)), apiSecret.password);
  await verifyRole(databaseUrl(apiSecret));
}

main().catch(error => {
  // Avoid printing SQL or connection details from credential setup errors.
  console.error('RDS role smoke failed:', error.name, error.code ?? '');
  process.exitCode = 1;
});
