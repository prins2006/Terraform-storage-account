import { useEffect } from 'react';
import { Pencil, Star, Trash2, X } from 'lucide-react';
import type { AnimeEntry } from '../types';
import { PosterArt } from './PosterArt';
import { StatusBadge } from './StatusBadge';

interface DetailModalProps {
  entry: AnimeEntry;
  canManage: boolean;
  onClose: () => void;
  onEdit: (entry: AnimeEntry) => void;
  onDelete: (entry: AnimeEntry) => void;
}

export function DetailModal({
  entry,
  canManage,
  onClose,
  onEdit,
  onDelete,
}: DetailModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="detail-modal-title">{entry.title}</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="detail-layout">
            <PosterArt
              title={entry.title}
              japaneseTitle={entry.japanese_title}
              year={entry.release_year}
              episodes={entry.episodes}
              theme={entry.accent_theme}
              coverUrl={entry.cover_url}
            />

            <div>
              {entry.japanese_title && (
                <p style={{ margin: '0 0 10px', color: 'var(--text-muted)', fontSize: '0.92rem' }}>
                  {entry.japanese_title}
                </p>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <StatusBadge status={entry.status} />
                <span className="rating-inline" style={{ fontSize: '0.9rem' }}>
                  <Star size={14} fill={entry.rating !== null ? 'currentColor' : 'none'} />
                  {entry.rating !== null ? `${entry.rating.toFixed(1)} / 10` : 'Not rated'}
                </span>
              </div>

              <div className="detail-meta-grid">
                <div className="detail-meta-item">
                  <div className="detail-meta-label">Studio</div>
                  <div className="detail-meta-val">{entry.studio}</div>
                </div>
                <div className="detail-meta-item">
                  <div className="detail-meta-label">Genre</div>
                  <div className="detail-meta-val">{entry.genre}</div>
                </div>
                <div className="detail-meta-item">
                  <div className="detail-meta-label">Release / Episodes</div>
                  <div className="detail-meta-val">
                    {entry.release_year} · {entry.episodes} ep
                  </div>
                </div>
                <div className="detail-meta-item">
                  <div className="detail-meta-label">Curated By</div>
                  <div className="detail-meta-val">{entry.owner_name || 'Member'}</div>
                </div>
              </div>

              <p className="detail-synopsis">
                {entry.synopsis || 'No synopsis has been recorded for this entry yet.'}
              </p>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onEdit(entry);
                }}
              >
                <Pencil size={15} />
                Edit
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  onClose();
                  onDelete(entry);
                }}
              >
                <Trash2 size={15} />
                Delete
              </button>
            </>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
