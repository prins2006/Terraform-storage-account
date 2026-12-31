import { useRef, useState, type FormEvent } from 'react';
import { Lock, Package, PlusCircle, Trash2, UploadCloud } from 'lucide-react';
import { api, formatMoney, getProductImageUrl } from '../api/client';
import type { AuthUser, CurrencyRate, Product } from '../types';

interface Props {
  categories: string[];
  products: Product[];
  currency: CurrencyRate;
  user: AuthUser;
  onCatalogChanged: () => Promise<void>;
}

export function AdminCatalogPanel({
  categories,
  products,
  currency,
  user,
  onCatalogChanged,
}: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceUsd, setPriceUsd] = useState('29.99');
  const [primaryCategory, setPrimaryCategory] = useState(categories[0] || 'accessories');
  const [extraCategory, setExtraCategory] = useState('');
  const [stockCount, setStockCount] = useState('50');
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!image) {
      setError('Please select a product image to upload to object storage.');
      return;
    }

    const cents = Math.round(parseFloat(priceUsd) * 100);
    if (!Number.isFinite(cents) || cents < 50) {
      setError('Enter a valid USD price (minimum $0.50).');
      return;
    }

    const combinedCategories = Array.from(
      new Set(
        [primaryCategory, ...extraCategory.split(',')]
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = await api.createProduct({
        name: name.trim(),
        description: description.trim(),
        priceUsdCents: cents,
        categories: combinedCategories,
        stockCount: parseInt(stockCount, 10) || 50,
        image,
      });
      setMessage(
        `Created "${created.name}" (${created.sku}) under [${created.categories.join(', ')}] and uploaded image to object key ${created.pictureKey}`,
      );
      setName('');
      setDescription('');
      setExtraCategory('');
      setImage(null);
      if (fileRef.current) fileRef.current.value = '';
      await onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setDeletingId(product.id);
    setError(null);
    setMessage(null);
    try {
      await api.deleteProduct(product.id);
      setMessage(`Deleted product "${product.name}" (${product.sku}) from catalog.`);
      await onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {!isAdmin && (
        <div className="alert alert-info" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 0 }}>
          <Lock size={16} />
          <span>
            Signed in as <strong>{user.username}</strong> ({user.role}). Publishing or deleting
            products requires the <strong>admin</strong> role. Sign out and log in as{' '}
            <span className="mono">admin / admin123</span> to manage catalog items.
          </span>
        </div>
      )}

      {error && <div className="alert alert-error" style={{ marginBottom: 0 }}>{error}</div>}
      {message && <div className="alert alert-success" style={{ marginBottom: 0 }}>{message}</div>}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <PlusCircle size={18} color="var(--accent)" />
              Add New Product (PostgreSQL + Object Storage)
            </h2>
          </div>

          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="prod-name">Product Name</label>
              <input
                id="prod-name"
                className="input"
                placeholder="e.g. Leather Travel Tote"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="prod-desc">Description</label>
              <textarea
                id="prod-desc"
                className="textarea"
                rows={3}
                placeholder="Short product description..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            <div className="form-row">
              <div className="field">
                <label htmlFor="prod-price">Price (USD)</label>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="0.50"
                  className="input"
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="prod-cat-select">Primary Category</label>
                <select
                  id="prod-cat-select"
                  className="select"
                  value={primaryCategory}
                  onChange={(e) => setPrimaryCategory(e.target.value)}
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="prod-stock">Stock Count</label>
                <input
                  id="prod-stock"
                  type="number"
                  min="0"
                  className="input"
                  value={stockCount}
                  onChange={(e) => setStockCount(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="prod-extra-cats">Additional Category Tags (optional)</label>
              <input
                id="prod-extra-cats"
                className="input"
                placeholder="e.g. travel, summer"
                value={extraCategory}
                onChange={(e) => setExtraCategory(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="prod-img">Product Image (stored via cloud identity)</label>
              <input
                ref={fileRef}
                id="prod-img"
                type="file"
                accept="image/*"
                className="input"
                onChange={(e) => setImage(e.target.files?.[0] || null)}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving || !isAdmin}>
              <UploadCloud size={16} />
              {saving ? 'Uploading & Saving...' : 'Publish Product to Store'}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Package size={18} color="var(--accent)" />
              Manage Catalog Products ({products.length})
            </h2>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Categories</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img
                          src={getProductImageUrl(p.pictureKey)}
                          alt={p.name}
                          style={{ width: 44, height: 34, objectFit: 'cover', border: '1px solid var(--rule)' }}
                        />
                        <div>
                          <strong>{p.name}</strong>
                          <div className="mono muted">{p.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {p.categories.map((c) => (
                        <span key={c} className="badge badge-neutral" style={{ marginRight: 4 }}>
                          {c}
                        </span>
                      ))}
                    </td>
                    <td style={{ fontWeight: 700 }}>{formatMoney(p.priceUsdCents, currency)}</td>
                    <td>{p.stockCount}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={!isAdmin || deletingId === p.id}
                        onClick={() => void handleDeleteProduct(p)}
                        aria-label={`Delete product ${p.name}`}
                      >
                        <Trash2 size={13} />
                        {deletingId === p.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
