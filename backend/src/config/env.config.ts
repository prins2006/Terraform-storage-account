export type CloudProviderType = 'aws' | 'azure' | 'gcp';
export type DbAuthMode = 'password' | 'iam';
export type DbSslMode = 'disable' | 'require' | 'no-verify';

export interface AppConfig {
  nodeEnv: string;
  serviceName: string;
  port: number;
  corsOrigin: string;
  jwtSecret: string;
  catalogServiceUrl: string;
  cloudProvider: CloudProviderType;
  database: {
    authMode: DbAuthMode;
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    sslMode: DbSslMode;
    iamTokenTtlSeconds: number;
    url?: string;
  };
  storage: {
    bucket: string;
  };
  aws: {
    region: string;
    endpointUrl?: string;
    publicEndpointUrl?: string;
    s3ForcePathStyle: boolean;
    assumeRoleArn?: string;
    roleSessionName: string;
  };
  azure: {
    clientId?: string;
    storageAccount?: string;
    storageContainer: string;
    endpointUrl?: string;
    publicEndpointUrl?: string;
  };
  gcp: {
    projectId?: string;
    storageBucket: string;
    endpointUrl?: string;
  };
}

function parseDatabaseUrlFallback(url?: string): Partial<AppConfig['database']> {
  if (!url) return {};
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname || undefined,
      port: parsed.port ? parseInt(parsed.port, 10) : undefined,
      name: parsed.pathname.replace(/^\//, '') || undefined,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    };
  } catch {
    return {};
  }
}

export default (): AppConfig => {
  const providerRaw = (process.env.CLOUD_PROVIDER || 'aws').toLowerCase();
  const cloudProvider: CloudProviderType =
    providerRaw === 'azure' || providerRaw === 'gcp' ? providerRaw : 'aws';

  const authModeRaw = (process.env.DB_AUTH_MODE || 'password').toLowerCase();
  const authMode: DbAuthMode = authModeRaw === 'iam' ? 'iam' : 'password';

  const sslModeRaw = (process.env.DB_SSL_MODE || 'disable').toLowerCase();
  const sslMode: DbSslMode =
    sslModeRaw === 'require' || sslModeRaw === 'no-verify' ? sslModeRaw : 'disable';

  const urlFallback = parseDatabaseUrlFallback(process.env.DATABASE_URL);

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    serviceName: process.env.SERVICE_NAME || 'catalog-service',
    port: parseInt(process.env.PORT || '3001', 10),
    corsOrigin: process.env.CORS_ORIGIN || '*',
    jwtSecret: process.env.JWT_SECRET || 'online-boutique-dev-jwt-secret-change-in-prod',
    catalogServiceUrl: process.env.CATALOG_SERVICE_URL || 'http://127.0.0.1:3001',
    cloudProvider,
    database: {
      authMode,
      host: process.env.DB_HOST || urlFallback.host || 'localhost',
      port: parseInt(process.env.DB_PORT || String(urlFallback.port || 5432), 10),
      name: process.env.DB_NAME || urlFallback.name || 'cloudvault',
      user: process.env.DB_USER || urlFallback.user || 'app_user',
      password: process.env.DB_PASSWORD ?? urlFallback.password ?? '',
      sslMode,
      iamTokenTtlSeconds: parseInt(process.env.DB_IAM_TOKEN_TTL_SECONDS || '600', 10),
      url: process.env.DATABASE_URL,
    },
    storage: {
      bucket: process.env.STORAGE_BUCKET || 'online-boutique-assets',
    },
    aws: {
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1',
      endpointUrl: process.env.AWS_ENDPOINT_URL || undefined,
      publicEndpointUrl:
        process.env.AWS_PUBLIC_ENDPOINT_URL || process.env.AWS_ENDPOINT_URL || undefined,
      s3ForcePathStyle: (process.env.AWS_S3_FORCE_PATH_STYLE || 'false').toLowerCase() === 'true',
      assumeRoleArn: process.env.AWS_ASSUME_ROLE_ARN || undefined,
      roleSessionName: process.env.AWS_ROLE_SESSION_NAME || 'online-boutique-session',
    },
    azure: {
      clientId: process.env.AZURE_CLIENT_ID || undefined,
      storageAccount: process.env.AZURE_STORAGE_ACCOUNT || undefined,
      storageContainer: process.env.AZURE_STORAGE_CONTAINER || 'online-boutique-assets',
      endpointUrl: process.env.AZURE_STORAGE_ENDPOINT || undefined,
      publicEndpointUrl: process.env.AZURE_STORAGE_PUBLIC_ENDPOINT || undefined,
    },
    gcp: {
      projectId: process.env.GCP_PROJECT_ID || undefined,
      storageBucket: process.env.GCP_STORAGE_BUCKET || 'online-boutique-assets',
      endpointUrl: process.env.GCP_STORAGE_ENDPOINT || undefined,
    },
  };
};
