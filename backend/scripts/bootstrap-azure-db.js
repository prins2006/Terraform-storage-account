const { execFileSync } = require('node:child_process');
const { Client } = require('pg');

function quoteIdentifier(identifier) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function quoteLiteral(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

async function provisionApplicationUser() {
  const database = process.env.DB_NAME || 'cloudvault';
  const administrator = process.env.DB_ADMIN_USER;
  const administratorPassword = process.env.DB_ADMIN_PASSWORD;
  const applicationPassword = process.env.DB_PASSWORD;

  if (!administrator || !administratorPassword || !applicationPassword) {
    throw new Error('Database administrator and application credentials must be configured');
  }

  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database,
    user: administrator,
    password: administratorPassword,
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10_000,
  });

  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', ['app_user']);
    if (exists.rowCount === 0) {
      await client.query('CREATE ROLE app_user LOGIN');
    }

    await client.query(`ALTER ROLE app_user LOGIN PASSWORD ${quoteLiteral(applicationPassword)}`);
    await client.query(`GRANT CONNECT ON DATABASE ${quoteIdentifier(database)} TO app_user`);
    await client.query('GRANT USAGE, CREATE ON SCHEMA public TO app_user');
    await client.query('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO app_user');
    await client.query('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO app_user');
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdentifier(administrator)} IN SCHEMA public GRANT ALL ON TABLES TO app_user`,
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdentifier(administrator)} IN SCHEMA public GRANT ALL ON SEQUENCES TO app_user`,
    );
  } finally {
    await client.end();
  }
}

async function main() {
  await provisionApplicationUser();
  console.log('[azure-db-bootstrap] Application database role is ready');
  execFileSync(process.execPath, ['scripts/migrate-with-auth.js'], {
    stdio: 'inherit',
    env: process.env,
  });
}

main().catch((error) => {
  console.error(
    '[azure-db-bootstrap] Database setup failed:',
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
