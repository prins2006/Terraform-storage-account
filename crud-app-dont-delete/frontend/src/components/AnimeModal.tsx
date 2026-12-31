import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  GENRE_SUGGESTIONS,
  STATUS_OPTIONS,
  THEME_OPTIONS,
  type AccentTheme,
  type AnimeEntry,
  type AnimePayload,
  type AnimeStatus,
} from '../types';
import { PosterArt } from './PosterArt';

interface AnimeModalProps {
  initial?: AnimeEntry | null;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: AnimePayload) => Promise<void>;
}

export function AnimeModal({ initial, saving, error, onClose, onSubmit }: AnimeModalProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [japaneseTitle, setJapaneseTitle] = useState(initial?.japanese_title ?? '');
  const [studio, setStudio] = useState(initial?.studio ?? '');
  const [genre, setGenre] = useState(initial?.genre ?? 'Action');
  const [releaseYear, setReleaseYear] = useState(String(initial?.release_year ?? new Date().getFullYear()));
  const [episodes, setEpisodes] = useState(String(initial?.episodes ?? 12));
  const [status, setStatus] = useState<AnimeStatus>(initial?.status ?? 'watching');
  const [rating, setRating] = useState(initial?.rating !== null && initial?.rating !== undefined ? String(initial.rating) : '');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(initial?.accent_theme ?? 'vermilion');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_url ?? '');
  const [synopsis, setSynopsis] = useState(initial?.synopsis ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsedYear = Number(releaseYear);
  const parsedEpisodes = Number(episodes);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!title.trim() || !studio.trim() || !genre.trim()) {
      setValidationError('Title, studio, and genre are required.');
      return;
    }
    if (!Number.isInteger(parsedYear) || parsedYear < 1917 || parsedYear > 2100) {
      setValidationError('Release year must be a valid year between 1917 and 2100.');
      return;
    }
    if (!Number.isInteger(parsedEpisodes) || parsedEpisodes < 1 || parsedEpisodes > 5000) {
      setValidationError('Episodes must be a whole number between 1 and 5000.');
      return;
    }

    let parsedRating: number | null = null;
    if (rating.trim() !== '') {
      const value = Number(rating);
      if (Number.isNaN(value) || value < 0 || value > 10) {
        setValidationError('Rating must be between 0.0 and 10.0.');
        return;
      }
      parsedRating = Math.round(value * 10) / 10;
    }

    await onSubmit({
      title: title.trim(),
      japanese_title: japaneseTitle.trim() || null,
      studio: studio.trim(),
      genre: genre.trim(),
      release_year: parsedYear,
      episodes: parsedEpisodes,
      status,
      rating: parsedRating,
      synopsis: synopsis.trim(),
      accent_theme: accentTheme,
      cover_url: coverUrl.trim() || null,
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="anime-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="anime-modal-title">{initial ? 'Edit Anime Entry' : 'Add Anime Entry'}</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {(validationError || error) && (
              <div className="alert alert-error" role="alert">
                <span>{validationError || error}</span>
              </div>
            )}

            <div className="modal-form-layout">
              <div>
                <PosterArt
                  title={title.trim() || 'Untitled Entry'}
                  japaneseTitle={japaneseTitle.trim() || null}
                  year={Number.isInteger(parsedYear) ? parsedYear : 2025}
                  episodes={Number.isInteger(parsedEpisodes) ? parsedEpisodes : 12}
                  theme={accentTheme}
                  coverUrl={coverUrl.trim() || null}
                  compact
                />
                <div className="field" style={{ marginTop: 12 }}>
                  <label>Poster Palette</label>
                  <div className="swatch-row">
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`swatch-btn${accentTheme === opt.value ? ' active' : ''}`}
                        onClick={() => setAccentTheme(opt.value)}
                        title={opt.label}
                        aria-label={`Select ${opt.label} poster theme`}
                      >
                        <span style={{ background: opt.swatch }} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="field">
                  <label htmlFor="anime-title">Title *</label>
                  <input
                    id="anime-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Samurai Champloo"
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="anime-jp-title">Japanese Title</label>
                  <input
                    id="anime-jp-title"
                    value={japaneseTitle}
                    onChange={(e) => setJapaneseTitle(e.target.value)}
                    placeholder="e.g. サムライチャンプルー"
                  />
                </div>

                <div className="field-row">
                  <div className="field">
                    <label htmlFor="anime-studio">Studio *</label>
                    <input
                      id="anime-studio"
                      value={studio}
                      onChange={(e) => setStudio(e.target.value)}
                      placeholder="e.g. Manglobe"
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="anime-genre">Genre *</label>
                    <input
                      id="anime-genre"
                      list="genre-suggestions"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      required
                    />
                    <datalist id="genre-suggestions">
                      {GENRE_SUGGESTIONS.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="field-row-3">
                  <div className="field">
                    <label htmlFor="anime-year">Year *</label>
                    <input
                      id="anime-year"
                      type="number"
                      min={1917}
                      max={2100}
                      value={releaseYear}
                      onChange={(e) => setReleaseYear(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="anime-episodes">Episodes *</label>
                    <input
                      id="anime-episodes"
                      type="number"
                      min={1}
                      max={5000}
                      value={episodes}
                      onChange={(e) => setEpisodes(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="anime-rating">Rating (0–10)</label>
                    <input
                      id="anime-rating"
                      type="number"
                      step="0.1"
                      min={0}
                      max={10}
                      value={rating}
                      onChange={(e) => setRating(e.target.value)}
                      placeholder="8.7"
                    />
                  </div>
                </div>

                <div className="field-row">
                  <div className="field">
                    <label htmlFor="anime-status">Watch Status</label>
                    <select
                      id="anime-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as AnimeStatus)}
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="anime-cover">Cover Image URL (optional)</label>
                    <input
                      id="anime-cover"
                      type="text"
                      value={coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      placeholder="/covers/name.jpg or https://..."
                    />
                  </div>
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="anime-synopsis">Description / Synopsis</label>
                  <textarea
                    id="anime-synopsis"
                    value={synopsis}
                    onChange={(e) => setSynopsis(e.target.value)}
                    placeholder="Write a brief description of the anime..."
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : initial ? 'Save Changes' : 'Create Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
