import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { User, UserDirectoryEntry, UserRole } from '../types';

interface UsersPanelProps {
  currentUser: User;
  onClose: () => void;
}

export function UsersPanel({ currentUser, onClose }: UsersPanelProps) {
  const [users, setUsers] = useState<UserDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listUsers();
      setUsers(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleRole = async (target: UserDirectoryEntry) => {
    const nextRole: UserRole = target.role === 'admin' ? 'user' : 'admin';
    setBusyId(target.id);
    setError(null);
    try {
      await api.updateUserRole(target.id, nextRole);
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update role');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="users-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="users-modal-title">User Directory (Admin)</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)' }}>
              <span className="spinner" />
              Loading directory…
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table" style={{ minWidth: 560 }}>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role</th>
                    <th>Entries</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((member) => (
                    <tr key={member.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{member.display_name}</div>
                        <div className="table-sub">{member.email}</div>
                      </td>
                      <td>
                        <span className={`mono-badge role-${member.role}`}>{member.role}</span>
                      </td>
                      <td>{member.entry_count}</td>
                      <td style={{ textAlign: 'right' }}>
                        {member.id === currentUser.id ? (
                          <span className="table-sub">Current session</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busyId === member.id}
                            onClick={() => toggleRole(member)}
                          >
                            {member.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
