import { Pencil, Star, Trash2 } from 'lucide-react';
import type { AnimeEntry } from '../types';
import { PosterArt } from './PosterArt';
import { StatusBadge } from './StatusBadge';

interface AnimeCardProps {
  entry: AnimeEntry;
  canManage: boolean;
  isOwner: boolean;
  onView: (entry: AnimeEntry) => void;
  onEdit: (entry: AnimeEntry) => void;
  onDelete: (entry: AnimeEntry) => void;
}

export function AnimeCard({
  entry,
  canManage,
  isOwner,
  onView,
  onEdit,
  onDelete,
}: AnimeCardProps) {
  return (
    <article className="anime-card">
      <div
        className="anime-card-poster"
        onClick={() => onView(entry)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onView(entry);
          }
        }}
        aria-label={`View details for ${entry.title}`}
      >
        <PosterArt
          title={entry.title}
          japaneseTitle={entry.japanese_title}
          year={entry.release_year}
          episodes={entry.episodes}
          theme={entry.accent_theme}
          coverUrl={entry.cover_url}
        />
      </div>

      <div className="anime-card-body">
        <h3 className="anime-card-title" onClick={() => onView(entry)}>
          {entry.title}
        </h3>

        <div className="anime-card-meta">
          <span>{entry.studio}</span>
          <span aria-hidden="true">·</span>
          <span>{entry.genre}</span>
          {isOwner && (
            <>
              <span aria-hidden="true">·</span>
              <span style={{ color: 'var(--accent)' }}>You</span>
            </>
          )}
        </div>

        <p className="anime-card-desc">
          {entry.synopsis || 'No description added yet.'}
        </p>

        <div style={{ marginTop: 2 }}>
          <StatusBadge status={entry.status} />
        </div>

        <div className="anime-card-footer">
          <span className="rating-inline">
            <Star size={13} fill={entry.rating !== null ? 'currentColor' : 'none'} />
            {entry.rating !== null ? entry.rating.toFixed(1) : 'NR'}
          </span>

          {canManage ? (
            <div className="card-actions">
              <button
                type="button"
                className="btn-icon"
                onClick={() => onEdit(entry)}
                aria-label={`Edit ${entry.title}`}
                title="Edit"
              >
                <Pencil size={15} />
              </button>
              <button
                type="button"
                className="btn-icon danger"
                onClick={() => onDelete(entry)}
                aria-label={`Delete ${entry.title}`}
                title="Delete"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ) : (
            <span className="table-sub">By {entry.owner_name || 'Member'}</span>
          )}
        </div>
      </div>
    </article>
  );
}
