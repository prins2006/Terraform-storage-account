export interface CloudIdentity {
  provider: 'aws' | 'azure' | 'gcp';
  accountId: string;
  principalId: string;
  arnOrResourceId: string;
  credentialSource: string;
  endpointMode: 'emulator' | 'cloud';
  endpointUrl?: string;
  assumedRoleArn?: string;
  verifiedAt: string;
}

export interface DiagnosticsResponse {
  timestamp: string;
  app: {
    name: string;
    serviceName?: string;
    nodeEnv: string;
    nodeVersion: string;
    uptimeSeconds: number;
  };
  cloud: {
    activeProvider: 'aws' | 'azure' | 'gcp';
    supportedProviders: Array<{
      id: string;
      status: string;
      emulator: string;
    }>;
    identity: CloudIdentity | null;
    identityError: string | null;
  };
  database: {
    healthy: boolean;
    authMode: 'password' | 'iam';
    host: string;
    port: number;
    database: string;
    user: string;
    sslMode: string;
    latencyMs?: number;
    error?: string;
    iamTokenDiagnostics?: {
      provider: string;
      authMode: 'password' | 'iam';
      lastGeneratedAt?: string;
      expiresAt?: string;
      tokenPreview?: string;
      generationCount: number;
    };
  };
  storage: {
    provider: 'aws' | 'azure' | 'gcp';
    healthy: boolean;
    bucket: string;
    endpointMode: 'emulator' | 'cloud';
    endpointUrl?: string;
    error?: string;
  };
}

export interface DbIamTokenTestResponse {
  provider: string;
  targetHost: string;
  targetPort: number;
  targetUser: string;
  activeDbAuthMode: 'password' | 'iam';
  cached: boolean;
  expiresAt: string;
  tokenPreview: string;
  note: string;
}

export interface CurrencyRate {
  code: string;
  symbol: string;
  rateFromUsd: number;
  label: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  pictureKey: string;
  priceUsdCents: number;
  categories: string[];
  stockCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  id: string;
  sessionId: string;
  productId: string;
  quantity: number;
  product: Product;
}

export interface CartResponse {
  sessionId: string;
  items: CartItem[];
  totalCount: number;
  subtotalUsdCents: number;
  shippingUsdCents: number;
  totalUsdCents: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unitPriceCents: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  sessionId: string;
  email: string;
  shippingAddress: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  status: string;
  receiptObjectKey?: string | null;
  processedByIamArn?: string | null;
  items: OrderItem[];
  createdAt: string;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: 'customer' | 'admin' | string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  actorIdentity: string;
  cloudProvider: string;
  dbAuthMode: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}
