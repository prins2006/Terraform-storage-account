/**
 * Runs `prisma migrate deploy` supporting BOTH `DB_AUTH_MODE=password` and `DB_AUTH_MODE=iam`.
 * In IAM mode, Prisma CLI cannot run our NestJS `@prisma/adapter-pg` pool password callback,
 * so this helper mints a short-lived cloud DB auth token (AWS RDS Signer) and passes it via
 * `DATABASE_URL` to the child `prisma migrate deploy` process without printing secrets.
 */
const { execSync } = require('node:child_process');
const { Signer } = require('@aws-sdk/rds-signer');
const { STSClient, AssumeRoleCommand } = require('@aws-sdk/client-sts');
const { fromNodeProviderChain } = require('@aws-sdk/credential-providers');

async function resolveAwsCredentials() {
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
  const endpoint = process.env.AWS_ENDPOINT_URL || undefined;
  const baseProvider = fromNodeProviderChain({
    clientConfig: { region, ...(endpoint ? { endpoint } : {}) },
  });

  const assumeRoleArn = process.env.AWS_ASSUME_ROLE_ARN;
  if (!assumeRoleArn) {
    return baseProvider;
  }

  const sts = new STSClient({
    region,
    credentials: baseProvider,
    ...(endpoint ? { endpoint } : {}),
  });

  const res = await sts.send(
    new AssumeRoleCommand({
      RoleArn: assumeRoleArn,
      RoleSessionName: process.env.AWS_ROLE_SESSION_NAME || 'cloudvault-migrate-session',
      DurationSeconds: 900,
    }),
  );

  return {
    accessKeyId: res.Credentials.AccessKeyId,
    secretAccessKey: res.Credentials.SecretAccessKey,
    sessionToken: res.Credentials.SessionToken,
  };
}

async function buildDatabaseUrl() {
  const authMode = (process.env.DB_AUTH_MODE || 'password').toLowerCase();
  const cloudProvider = (process.env.CLOUD_PROVIDER || 'aws').toLowerCase();
  const host = process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || '5432', 10);
  const name = process.env.DB_NAME || 'cloudvault';
  const user = process.env.DB_USER || 'app_user';
  const sslMode = (process.env.DB_SSL_MODE || 'disable').toLowerCase();
  const sslQuery = sslMode === 'disable' ? 'sslmode=disable' : sslMode === 'require' ? 'sslmode=verify-full' : 'sslmode=no-verify';

  if (authMode !== 'iam') {
    if (process.env.DATABASE_URL) {
      return process.env.DATABASE_URL;
    }
    const password = encodeURIComponent(process.env.DB_PASSWORD || '');
    return `postgresql://${encodeURIComponent(user)}:${password}@${host}:${port}/${name}?schema=public&${sslQuery}`;
  }

  if (cloudProvider === 'azure') {
    const { DefaultAzureCredential } = require('@azure/identity');
    const credential = new DefaultAzureCredential({
      managedIdentityClientId: process.env.AZURE_CLIENT_ID || undefined,
    });
    const token = await credential.getToken(
      'https://ossrdbms-aad.database.windows.net/.default',
    );
    if (!token) {
      throw new Error('Azure credential provider did not return a PostgreSQL access token');
    }
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(token.token)}@${host}:${port}/${name}?schema=public&${sslQuery}`;
  }

  if (cloudProvider !== 'aws') {
    throw new Error(`IAM migration token generation is not yet implemented for CLOUD_PROVIDER=${cloudProvider}`);
  }

  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
  const credentials = await resolveAwsCredentials();
  const signer = new Signer({
    hostname: host,
    port,
    username: user,
    region,
    credentials,
  });

  const token = await signer.getAuthToken();
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(token)}@${host}:${port}/${name}?schema=public&${sslQuery}`;
}

async function main() {
  const databaseUrl = await buildDatabaseUrl();
  const env = { ...process.env, DATABASE_URL: databaseUrl };

  console.log(
    `[migrate-with-auth] Running prisma migrate deploy (DB_AUTH_MODE=${process.env.DB_AUTH_MODE || 'password'}, CLOUD_PROVIDER=${process.env.CLOUD_PROVIDER || 'aws'})`,
  );
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env });

  if ((process.env.RUN_DB_SEED || 'true').toLowerCase() === 'true') {
    console.log('[migrate-with-auth] Running seed if database is empty...');
    execSync('node dist/prisma/seed.js', { stdio: 'inherit', env });
  }
}

main().catch((err) => {
  console.error('[migrate-with-auth] Migration failed:', err.message);
  process.exit(1);
});
