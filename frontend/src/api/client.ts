import type {
  AuditLogRecord,
  AuthResponse,
  AuthUser,
  CartResponse,
  CurrencyRate,
  DbIamTokenTestResponse,
  DiagnosticsResponse,
  OrderRecord,
  Product,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const SESSION_STORAGE_KEY = 'ob_session_id';
const TOKEN_STORAGE_KEY = 'ob_auth_token';

export function getSessionId(): string {
  let id = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!id) {
    id = `ob-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(SESSION_STORAGE_KEY, id);
  }
  return id;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('x-session-id', getSessionId());
  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed.message) {
        message = Array.isArray(parsed.message) ? parsed.message.join(', ') : parsed.message;
      }
    } catch {
      if (text) message = text;
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export function getProductImageUrl(pictureKey: string): string {
  const fileName = pictureKey.split('/').pop() || pictureKey;
  return `${API_BASE}/api/v1/media/products/${encodeURIComponent(fileName)}`;
}

export function formatMoney(usdCents: number, currency: CurrencyRate): string {
  const converted = (usdCents / 100) * currency.rateFromUsd;
  if (currency.code === 'JPY') {
    return `${currency.symbol}${Math.round(converted).toLocaleString()}`;
  }
  return `${currency.symbol}${converted.toFixed(2)}`;
}

export const api = {
  login: (username: string, password: string) =>
    request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<AuthUser>('/api/v1/auth/me'),

  getCurrencies: () => request<CurrencyRate[]>('/api/v1/currencies'),

  getCategories: () => request<string[]>('/api/v1/categories'),

  listProducts: (q?: string, category?: string) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category && category !== 'all') params.set('category', category);
    const qs = params.toString();
    return request<Product[]>(`/api/v1/products${qs ? `?${qs}` : ''}`);
  },

  getProduct: (id: string) =>
    request<{ product: Product; recommendations: Product[] }>(`/api/v1/products/${id}`),

  createProduct: (payload: {
    name: string;
    description: string;
    priceUsdCents: number;
    categories: string[];
    stockCount: number;
    image: File;
  }) => {
    const form = new FormData();
    form.append('name', payload.name);
    form.append('description', payload.description);
    form.append('priceUsdCents', String(payload.priceUsdCents));
    form.append('categories', payload.categories.join(','));
    form.append('stockCount', String(payload.stockCount));
    form.append('image', payload.image);
    return request<Product>('/api/v1/products', {
      method: 'POST',
      body: form,
    });
  },

  deleteProduct: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/v1/products/${id}`, {
      method: 'DELETE',
    }),

  getCart: () => request<CartResponse>('/api/v1/cart'),

  addToCart: (productId: string, quantity = 1) =>
    request<CartResponse>('/api/v1/cart/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, quantity }),
    }),

  updateCartItem: (productId: string, quantity: number) =>
    request<CartResponse>(`/api/v1/cart/items/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<CartResponse>('/api/v1/cart', { method: 'DELETE' }),

  listOrders: () => request<OrderRecord[]>('/api/v1/orders'),

  checkout: (payload: {
    email: string;
    shippingAddress: string;
    city: string;
    state: string;
    zipCode: string;
    country: string;
    currency: string;
  }) =>
    request<OrderRecord>('/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getReceiptDownloadUrl: (orderId: string) =>
    `${API_BASE}/api/v1/orders/${orderId}/receipt`,

  presignReceipt: (orderId: string) =>
    request<{ url: string; expiresInSeconds: number; orderNumber: string }>(
      `/api/v1/orders/${orderId}/receipt/presign`,
    ),

  deleteOrder: (orderId: string) =>
    request<{ deleted: boolean; id: string; orderNumber: string }>(
      `/api/v1/orders/${orderId}`,
      { method: 'DELETE' },
    ),

  getDiagnostics: () => request<DiagnosticsResponse>('/api/v1/diagnostics'),

  getOrdersDiagnostics: () => request<DiagnosticsResponse>('/api/v1/orders-diagnostics'),

  testDbIamToken: () =>
    request<DbIamTokenTestResponse>('/api/v1/diagnostics/test-db-iam-token', {
      method: 'POST',
    }),

  testOrdersDbIamToken: () =>
    request<DbIamTokenTestResponse>('/api/v1/orders-diagnostics/test-db-iam-token', {
      method: 'POST',
    }),

  listAuditLogs: (limit = 30) =>
    request<AuditLogRecord[]>(`/api/v1/audit-logs?limit=${limit}`),
};
