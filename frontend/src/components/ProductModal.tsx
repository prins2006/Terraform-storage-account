import { useState } from 'react';
import { ShoppingBag, X } from 'lucide-react';
import { formatMoney, getProductImageUrl } from '../api/client';
import type { CurrencyRate, Product } from '../types';

interface Props {
  product: Product;
  recommendations: Product[];
  currency: CurrencyRate;
  onClose: () => void;
  onAddToCart: (productId: string, quantity: number) => Promise<void>;
  onSelectProduct: (product: Product) => void;
}

export function ProductModal({
  product,
  recommendations,
  currency,
  onClose,
  onAddToCart,
  onSelectProduct,
}: Props) {
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    setAdding(true);
    try {
      await onAddToCart(product.id, quantity);
      onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <span className="badge badge-neutral">SKU: {product.sku}</span>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close product modal">
            <X size={16} />
          </button>
        </div>

        <div className="grid-2" style={{ alignItems: 'center', marginBottom: 24 }}>
          <div style={{ border: '1px solid var(--rule)', overflow: 'hidden', background: 'var(--paper-alt)' }}>
            <img
              src={getProductImageUrl(product.pictureKey)}
              alt={product.name}
              style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block' }}
            />
          </div>

          <div>
            <h2 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 28 }}>
              {product.name}
            </h2>
            <div className="mono" style={{ fontSize: 20, fontWeight: 600, color: 'var(--accent)', marginBottom: 12 }}>
              {formatMoney(product.priceUsdCents, currency)}
            </div>
            <p style={{ color: 'var(--ink-soft)', lineHeight: 1.6, marginBottom: 14, fontSize: 14 }}>
              {product.description}
            </p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
              {product.categories.map((cat) => (
                <span key={cat} className="badge badge-neutral">
                  {cat}
                </span>
              ))}
              <span className="badge badge-green">{product.stockCount} in stock</span>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <label htmlFor="modal-qty" className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                QTY
              </label>
              <select
                id="modal-qty"
                className="select"
                style={{ width: 84 }}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={adding}
                onClick={() => void handleAdd()}
              >
                <ShoppingBag size={16} />
                {adding ? 'Adding...' : 'Add to Cart'}
              </button>
            </div>
          </div>
        </div>

        {recommendations.length > 0 && (
          <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 18 }}>
            <h3 className="mono" style={{ margin: '0 0 12px', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Related Items
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
              {recommendations.map((rec) => (
                <div
                  key={rec.id}
                  onClick={() => onSelectProduct(rec)}
                  style={{ cursor: 'pointer', border: '1px solid var(--rule)', padding: 8, background: 'var(--paper)' }}
                >
                  <img
                    src={getProductImageUrl(rec.pictureKey)}
                    alt={rec.name}
                    style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block' }}
                  />
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 6 }}>{rec.name}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                    {formatMoney(rec.priceUsdCents, currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
