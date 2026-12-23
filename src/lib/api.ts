import type {
  ActivityAttempt,
  ActivitySet,
  AdminActivityRow,
  AdminAttemptRow,
  AdminMaterialRow,
  AdminOverview,
  AdminUserDetails,
  AdminUserSummary,
  AppSettings,
  AuthUser,
  FlashcardSRS,
  StudyMaterial,
  UserRole,
} from '../types';

const TOKEN_KEY = 'recalliq_auth_token';
const API_BASE_KEY = 'recalliq_api_base';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function getApiBaseUrl(): string {
  try {
    const saved = localStorage.getItem(API_BASE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore
  }
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  return '';
}

export function setApiBaseUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) localStorage.setItem(API_BASE_KEY, clean);
    else localStorage.removeItem(API_BASE_KEY);
  } catch {
    // ignore
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const base = getApiBaseUrl();
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${base}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) || `Request failed (HTTP ${res.status})`;
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export const api = {
  health: () =>
    apiFetch<{ ok: boolean; service: string; database: string; usersCount: number }>('/api/health'),

  register: (payload: { name: string; email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bootstrap: () =>
    apiFetch<{
      user: AuthUser;
      materials: StudyMaterial[];
      activities: ActivitySet[];
      attempts: ActivityAttempt[];
      srs: Record<string, FlashcardSRS>;
      settings: Partial<AppSettings> | null;
    }>('/api/bootstrap'),

  saveMaterial: (material: StudyMaterial) =>
    apiFetch<{ ok: boolean; id: string }>('/api/materials', {
      method: 'PUT',
      body: JSON.stringify(material),
    }),

  deleteMaterial: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/materials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveActivity: (activity: ActivitySet) =>
    apiFetch<{ ok: boolean; id: string }>('/api/activities', {
      method: 'PUT',
      body: JSON.stringify(activity),
    }),

  deleteActivity: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/activities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveAttempt: (attempt: ActivityAttempt) =>
    apiFetch<{ ok: boolean; id: string }>('/api/attempts', {
      method: 'POST',
      body: JSON.stringify(attempt),
    }),

  saveSrs: (card: FlashcardSRS) =>
    apiFetch<{ ok: boolean }>('/api/srs', {
      method: 'PUT',
      body: JSON.stringify(card),
    }),

  saveSettings: (settings: AppSettings) =>
    apiFetch<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  syncImport: (payload: {
    materials: StudyMaterial[];
    activities: ActivitySet[];
    attempts: ActivityAttempt[];
    srs: Record<string, FlashcardSRS>;
  }) =>
    apiFetch<{ ok: boolean; imported: { materials: number; activities: number; attempts: number } }>(
      '/api/sync/import',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Admin endpoints
  adminOverview: () => apiFetch<AdminOverview>('/api/admin/overview'),

  adminUsers: () => apiFetch<{ users: AdminUserSummary[] }>('/api/admin/users'),

  adminCreateUser: (payload: { name: string; email: string; password: string; role: UserRole }) =>
    apiFetch<{ user: AuthUser }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateUser: (
    id: string,
    payload: { name?: string; role?: UserRole; status?: 'active' | 'disabled'; password?: string }
  ) =>
    apiFetch<{ user: AuthUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminDeleteUser: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminUserDetails: (id: string) =>
    apiFetch<AdminUserDetails>(`/api/admin/users/${encodeURIComponent(id)}/details`),

  adminMaterials: () => apiFetch<{ materials: AdminMaterialRow[] }>('/api/admin/materials'),

  adminDeleteMaterial: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/materials/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminActivities: () => apiFetch<{ activities: AdminActivityRow[] }>('/api/admin/activities'),

  adminDeleteActivity: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/activities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminAttempts: () => apiFetch<{ attempts: AdminAttemptRow[] }>('/api/admin/attempts'),
};
