import type {
  AnimeEntry,
  AnimePayload,
  AnimeStats,
  HealthInfo,
  TokenResponse,
  User,
  UserDirectoryEntry,
  UserRole,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/$/, '');
const TOKEN_KEY = 'anivault_access_token';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the backend API. Check that the server is running and CORS is configured.');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (body && typeof body === 'object' && 'detail' in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === 'string') {
        message = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        if (first && typeof first === 'object' && 'msg' in first) {
          message = String((first as { msg: unknown }).msg);
        }
      }
    }
    throw new ApiError(response.status, message);
  }

  return body as T;
}

export const api = {
  baseUrl: API_BASE,

  health: () => request<HealthInfo>('/api/health'),

  login: (payload: { email: string; password: string }) =>
    request<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<User>('/api/auth/me'),

  listUsers: () => request<UserDirectoryEntry[]>('/api/users'),

  updateUserRole: (userId: string, role: UserRole) =>
    request<User>(`/api/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  getStats: () => request<AnimeStats>('/api/anime/stats'),

  listAnime: (params: {
    search?: string;
    status?: string;
    genre?: string;
    mine?: boolean;
    sort?: string;
  }) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.genre) query.set('genre', params.genre);
    if (params.mine) query.set('mine', 'true');
    if (params.sort) query.set('sort', params.sort);
    const qs = query.toString();
    return request<AnimeEntry[]>(`/api/anime${qs ? `?${qs}` : ''}`);
  },

  createAnime: (payload: AnimePayload) =>
    request<AnimeEntry>('/api/anime', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAnime: (id: string, payload: Partial<AnimePayload>) =>
    request<AnimeEntry>(`/api/anime/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAnime: (id: string) =>
    request<void>(`/api/anime/${id}`, {
      method: 'DELETE',
    }),
};
