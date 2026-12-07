import { useState, type FormEvent } from 'react';
import { CheckCircle2, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { api, formatMoney, getProductImageUrl } from '../api/client';
import type { CartResponse, CurrencyRate, OrderRecord } from '../types';

interface Props {
  cart: CartResponse;
  currency: CurrencyRate;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onOrderPlaced: (order: OrderRecord) => void;
}

export function CartDrawer({ cart, currency, onClose, onRefresh, onOrderPlaced }: Props) {
  const [email, setEmail] = useState('devops@example.com');
  const [shippingAddress, setShippingAddress] = useState('1600 Amphitheatre Pkwy');
  const [city, setCity] = useState('Mountain View');
  const [state, setState] = useState('CA');
  const [zipCode, setZipCode] = useState('94043');
  const [country, setCountry] = useState('United States');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQty = async (productId: string, nextQty: number) => {
    setError(null);
    try {
      await api.updateCartItem(productId, nextQty);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    }
  };

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const order = await api.checkout({
        email,
        shippingAddress,
        city,
        state,
        zipCode,
        country,
        currency: currency.code,
      });
      await onRefresh();
      onOrderPlaced(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 22 }}>
            <ShoppingCart size={20} color="var(--accent)" />
            Your Cart ({cart.totalCount})
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close cart">
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {cart.items.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 10px', color: 'var(--muted)' }}>
            Your shopping cart is empty. Add items from the boutique catalog!
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gap: 12 }}>
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '68px 1fr auto',
                    gap: 12,
                    alignItems: 'center',
                    paddingBottom: 12,
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <img
                    src={getProductImageUrl(item.product.pictureKey)}
                    alt={item.product.name}
                    style={{ width: 68, height: 52, objectFit: 'cover', border: '1px solid var(--rule)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{item.product.name}</div>
                    <div className="mono" style={{ fontSize: 13, color: 'var(--accent)', fontWeight: 600 }}>
                      {formatMoney(item.product.priceUsdCents * item.quantity, currency)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleQty(item.productId, item.quantity - 1)}
                      aria-label="Decrease quantity"
                    >
                      <Minus size={12} />
                    </button>
                    <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 600 }}>
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleQty(item.productId, item.quantity + 1)}
                      aria-label="Increase quantity"
                    >
                      <Plus size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void handleQty(item.productId, 0)}
                      aria-label={`Remove ${item.product.name}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ background: 'var(--paper)', border: '1px solid var(--rule)', padding: 14, display: 'grid', gap: 6, fontSize: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="muted">Subtotal</span>
                <span className="mono">{formatMoney(cart.subtotalUsdCents, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="muted">Shipping</span>
                <span className="mono">
                  {cart.shippingUsdCents === 0
                    ? 'FREE'
                    : formatMoney(cart.shippingUsdCents, currency)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16, borderTop: '1px solid var(--rule)', paddingTop: 8, marginTop: 4 }}>
                <span>Total</span>
                <span className="mono" style={{ color: 'var(--accent)' }}>
                  {formatMoney(cart.totalUsdCents, currency)}
                </span>
              </div>
            </div>

            <form className="form-grid" onSubmit={handleCheckout}>
              <h3 style={{ margin: '4px 0 0', fontSize: 15 }}>Shipping &amp; Checkout</h3>
              <div className="field">
                <label htmlFor="chk-email">Email</label>
                <input
                  id="chk-email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="chk-addr">Street Address</label>
                <input
                  id="chk-addr"
                  className="input"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  required
                />
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="chk-city">City</label>
                  <input
                    id="chk-city"
                    className="input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="chk-state">State</label>
                  <input
                    id="chk-state"
                    className="input"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="chk-zip">Zip Code</label>
                  <input
                    id="chk-zip"
                    className="input"
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="chk-country">Country</label>
                  <input
                    id="chk-country"
                    className="input"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <CheckCircle2 size={16} />
                {submitting ? 'Placing Order & Archiving Receipt to S3...' : 'Place Order'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
