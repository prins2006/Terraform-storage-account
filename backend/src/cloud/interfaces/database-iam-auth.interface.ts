export interface DatabaseTokenRequest {
  host: string;
  port: number;
  user: string;
  database: string;
}

export interface DatabaseAuthTokenInfo {
  token: string;
  provider: 'aws' | 'azure' | 'gcp';
  expiresAt: string;
  cached: boolean;
  tokenPreview: string;
}

export interface DatabaseTokenDiagnostics {
  provider: 'aws' | 'azure' | 'gcp';
  authMode: 'iam' | 'password';
  lastGeneratedAt?: string;
  expiresAt?: string;
  tokenPreview?: string;
  generationCount: number;
}

export interface DatabaseIamAuthProvider {
  readonly providerName: 'aws' | 'azure' | 'gcp';
  getAuthToken(req: DatabaseTokenRequest): Promise<DatabaseAuthTokenInfo>;
  getDiagnostics(): DatabaseTokenDiagnostics;
}
