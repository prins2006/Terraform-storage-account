import { useCallback, useEffect, useState } from 'react';
import {
  LayoutGrid,
  List,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AnimeCard } from '../components/AnimeCard';
import { AnimeModal } from '../components/AnimeModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { DetailModal } from '../components/DetailModal';
import { StatusBadge } from '../components/StatusBadge';
import { UsersPanel } from '../components/UsersPanel';
import {
  STATUS_OPTIONS,
  type AnimeEntry,
  type AnimePayload,
  type AnimeStats,
  type HealthInfo,
  type User,
} from '../types';

interface CatalogPageProps {
  user: User;
  health: HealthInfo | null;
  onLogout: () => void;
  onUnauthorized: () => void;
}

export function CatalogPage({ user, health, onLogout, onUnauthorized }: CatalogPageProps) {
  const [entries, setEntries] = useState<AnimeEntry[]>([]);
  const [stats, setStats] = useState<AnimeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [genreFilter, setGenreFilter] = useState('');
  const [sort, setSort] = useState('updated_desc');
  const [mineOnly, setMineOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [viewing, setViewing] = useState<AnimeEntry | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnimeEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AnimeEntry | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);

  const handleApiError = useCallback(
    (err: unknown, fallback: string): string => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onUnauthorized();
        }
        return err.message;
      }
      return fallback;
    },
    [onUnauthorized]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listData, statsData] = await Promise.all([
        api.listAnime({
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          genre: genreFilter || undefined,
          mine: mineOnly,
          sort,
        }),
        api.getStats(),
      ]);
      setEntries(listData);
      setStats(statsData);
    } catch (err) {
      setError(handleApiError(err, 'Failed to load catalog'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, genreFilter, mineOnly, sort, handleApiError]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadData();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const canManage = (entry: AnimeEntry) => user.role === 'admin' || entry.owner_id === user.id;

  const openCreate = () => {
    setEditing(null);
    setModalError(null);
    setModalOpen(true);
  };

  const openEdit = (entry: AnimeEntry) => {
    setEditing(entry);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSave = async (payload: AnimePayload) => {
    setSaving(true);
    setModalError(null);
    try {
      if (editing) {
        await api.updateAnime(editing.id, payload);
        setNotice(`Updated "${payload.title}".`);
      } else {
        await api.createAnime(payload);
        setNotice(`Added "${payload.title}" to the archive.`);
      }
      setModalOpen(false);
      setEditing(null);
      await loadData();
    } catch (err) {
      setModalError(handleApiError(err, 'Failed to save entry'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await api.deleteAnime(deleting.id);
      setNotice(`Removed "${deleting.title}".`);
      setDeleting(null);
      await loadData();
    } catch (err) {
      setError(handleApiError(err, 'Failed to delete entry'));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const initials = user.display_name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-left">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true" />
              <span className="brand-name">AniVault</span>
            </div>
            {health && (
              <span
                className={`mono-badge hide-mobile ${
                  health.internal_service_use ? 'mode-internal' : 'mode-solo'
                }`}
                title={
                  health.internal_service_use
                    ? 'Backend delegates anime CRUD to internal-service via API key'
                    : 'Backend executes anime CRUD directly against PostgreSQL'
                }
              >
                <span className="dot" aria-hidden="true" />
                {health.internal_service_use ? 'Internal Svc' : 'Solo Mode'}
              </span>
            )}
          </div>

          <div className="topbar-right">
            {user.role === 'admin' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setUsersOpen(true)}
              >
                <Users size={15} />
                <span className="hide-mobile">Users</span>
              </button>
            )}

            <div className="user-chip" title={user.email}>
              <span className="user-avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="user-name">{user.display_name}</span>
              <span className={`mono-badge role-${user.role}`} style={{ padding: '2px 6px' }}>
                {user.role}
              </span>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onLogout}
              aria-label="Sign out"
            >
              <LogOut size={15} />
              <span className="hide-mobile">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="page-hero">
          <div>
            <h1 className="page-title">Anime Archive</h1>
            <p className="page-subtitle">
              Track series, ratings, and studio collections.{' '}
              {user.role === 'admin'
                ? 'Admin access lets you manage any entry and user roles.'
                : 'You can edit or remove entries you created.'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadData}
              disabled={loading}
              aria-label="Refresh catalog"
            >
              <RefreshCw size={15} />
              <span className="hide-mobile">Refresh</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} />
              Add Entry
            </button>
          </div>
        </section>

        <section className="stats-grid" aria-label="Catalog statistics">
          <div className="stat-card">
            <div className="stat-label">Total Entries</div>
            <div className="stat-value">{stats ? stats.total : '—'}</div>
            <div className="stat-note">
              {stats ? `${stats.studios_count} studio${stats.studios_count === 1 ? '' : 's'}` : 'Loading'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Completed</div>
            <div className="stat-value">{stats ? stats.completed : '—'}</div>
            <div className="stat-note">Finished runs</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Watching</div>
            <div className="stat-value">{stats ? stats.watching : '—'}</div>
            <div className="stat-note">Currently active</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Average Score</div>
            <div className="stat-value">
              {stats?.average_rating !== null && stats?.average_rating !== undefined
                ? stats.average_rating.toFixed(1)
                : '—'}
            </div>
            <div className="stat-note">Out of 10.0</div>
          </div>
        </section>

        {notice && (
          <div className="alert alert-success" role="status">
            <span>{notice}</span>
            <button type="button" className="btn-icon" onClick={() => setNotice(null)} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
              Retry
            </button>
          </div>
        )}

        <section className="toolbar" aria-label="Filter and sort catalog">
          <div className="toolbar-row">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, Japanese title, studio, or genre…"
                aria-label="Search anime catalog"
              />
            </div>

            <select
              className="toolbar-select"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              aria-label="Filter by genre"
            >
              <option value="">All Genres</option>
              {(stats?.genres ?? []).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              className="toolbar-select"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort entries"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="rating_desc">Highest Rated</option>
              <option value="year_desc">Newest Release</option>
              <option value="title_asc">Title A–Z</option>
            </select>

            <button
              type="button"
              className={`filter-pill${mineOnly ? ' active' : ''}`}
              style={{ height: 38, borderRadius: 'var(--radius-sm)' }}
              onClick={() => setMineOnly((prev) => !prev)}
            >
              My Entries
            </button>

            <div className="view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={viewMode === 'grid' ? 'active' : ''}
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                title="Grid view"
              >
                <LayoutGrid size={16} />
              </button>
              <button
                type="button"
                className={viewMode === 'table' ? 'active' : ''}
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                title="Table view"
              >
                <List size={16} />
              </button>
            </div>
          </div>

          <div className="pill-row">
            <button
              type="button"
              className={`filter-pill${statusFilter === '' ? ' active' : ''}`}
              onClick={() => setStatusFilter('')}
            >
              All Statuses
            </button>
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`filter-pill${statusFilter === opt.value ? ' active' : ''}`}
                onClick={() => setStatusFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <div className="anime-grid" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="skeleton-card" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <h3>No matching entries</h3>
            <p>
              {search || statusFilter || genreFilter || mineOnly
                ? 'Try clearing your active filters or search query to see more titles.'
                : 'Your archive is empty. Add the first anime entry to test the CRUD pipeline.'}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              {(search || statusFilter || genreFilter || mineOnly) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('');
                    setGenreFilter('');
                    setMineOnly(false);
                  }}
                >
                  Clear Filters
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} />
                Add Entry
              </button>
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          <section className="anime-grid" aria-label="Anime entries">
            {entries.map((entry) => (
              <AnimeCard
                key={entry.id}
                entry={entry}
                canManage={canManage(entry)}
                isOwner={entry.owner_id === user.id}
                onView={setViewing}
                onEdit={openEdit}
                onDelete={setDeleting}
              />
            ))}
          </section>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Studio</th>
                  <th>Genre</th>
                  <th>Year / Ep</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Owner</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <button
                        type="button"
                        className="table-title-btn"
                        onClick={() => setViewing(entry)}
                      >
                        {entry.title}
                      </button>
                      {entry.japanese_title && (
                        <div className="table-sub">{entry.japanese_title}</div>
                      )}
                      {entry.synopsis && (
                        <div className="table-desc">{entry.synopsis}</div>
                      )}
                    </td>
                    <td>{entry.studio}</td>
                    <td>{entry.genre}</td>
                    <td>
                      {entry.release_year} · {entry.episodes} ep
                    </td>
                    <td>
                      <StatusBadge status={entry.status} />
                    </td>
                    <td>
                      <span className="rating-inline">
                        <Star size={12} fill={entry.rating !== null ? 'currentColor' : 'none'} />
                        {entry.rating !== null ? entry.rating.toFixed(1) : 'NR'}
                      </span>
                    </td>
                    <td className="table-sub">
                      {entry.owner_id === user.id ? 'You' : entry.owner_name || 'Member'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {canManage(entry) ? (
                        <div className="card-actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => openEdit(entry)}
                            aria-label={`Edit ${entry.title}`}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon danger"
                            onClick={() => setDeleting(entry)}
                            aria-label={`Delete ${entry.title}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ) : (
                        <span className="table-sub">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {viewing && (
        <DetailModal
          entry={viewing}
          canManage={canManage(viewing)}
          onClose={() => setViewing(null)}
          onEdit={openEdit}
          onDelete={setDeleting}
        />
      )}

      {modalOpen && (
        <AnimeModal
          initial={editing}
          saving={saving}
          error={modalError}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
          onSubmit={handleSave}
        />
      )}

      {deleting && (
        <ConfirmModal
          title="Delete Entry"
          message={`Remove "${deleting.title}" permanently from the archive? This cannot be undone.`}
          confirmLabel="Delete Entry"
          busy={deleteBusy}
          onCancel={() => setDeleting(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {usersOpen && user.role === 'admin' && (
        <UsersPanel currentUser={user} onClose={() => setUsersOpen(false)} />
      )}
    </div>
  );
}
