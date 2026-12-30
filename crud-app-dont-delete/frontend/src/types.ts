export type UserRole = 'admin' | 'user';

export type AnimeStatus =
  | 'watching'
  | 'completed'
  | 'plan_to_watch'
  | 'on_hold'
  | 'dropped';

export type AccentTheme =
  | 'vermilion'
  | 'indigo'
  | 'gold'
  | 'sage'
  | 'slate'
  | 'plum';

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export interface UserDirectoryEntry extends User {
  entry_count: number;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface HealthInfo {
  status: string;
  service: string;
  mode: 'solo' | 'internal-service';
  internal_service_use: boolean;
}

export interface AnimeEntry {
  id: string;
  title: string;
  japanese_title: string | null;
  studio: string;
  genre: string;
  release_year: number;
  episodes: number;
  status: AnimeStatus;
  rating: number | null;
  synopsis: string;
  accent_theme: AccentTheme;
  cover_url: string | null;
  owner_id: string;
  owner_name: string;
  created_at: string;
  updated_at: string;
}

export interface AnimePayload {
  title: string;
  japanese_title: string | null;
  studio: string;
  genre: string;
  release_year: number;
  episodes: number;
  status: AnimeStatus;
  rating: number | null;
  synopsis: string;
  accent_theme: AccentTheme;
  cover_url: string | null;
}

export interface AnimeStats {
  total: number;
  watching: number;
  completed: number;
  plan_to_watch: number;
  on_hold: number;
  dropped: number;
  average_rating: number | null;
  studios_count: number;
  genres: string[];
}

export const STATUS_OPTIONS: { value: AnimeStatus; label: string }[] = [
  { value: 'watching', label: 'Watching' },
  { value: 'completed', label: 'Completed' },
  { value: 'plan_to_watch', label: 'Plan to Watch' },
  { value: 'on_hold', label: 'On Hold' },
  { value: 'dropped', label: 'Dropped' },
];

export const THEME_OPTIONS: { value: AccentTheme; label: string; swatch: string }[] = [
  { value: 'vermilion', label: 'Vermilion', swatch: '#e04f3e' },
  { value: 'indigo', label: 'Indigo', swatch: '#5f76b8' },
  { value: 'gold', label: 'Gold', swatch: '#d9a452' },
  { value: 'sage', label: 'Sage', swatch: '#689f86' },
  { value: 'slate', label: 'Slate', swatch: '#70879e' },
  { value: 'plum', label: 'Plum', swatch: '#9c6b98' },
];

export const GENRE_SUGGESTIONS = [
  'Action',
  'Adventure',
  'Drama',
  'Fantasy',
  'Historical',
  'Mystery',
  'Sci-Fi',
  'Slice of Life',
  'Thriller',
];

export function statusLabel(status: AnimeStatus): string {
  return STATUS_OPTIONS.find((item) => item.value === status)?.label ?? status;
}
