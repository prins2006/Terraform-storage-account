import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LogOut,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  User,
} from 'lucide-react';
import {
  api,
  formatMoney,
  getProductImageUrl,
  getSessionId,
  getStoredToken,
  setStoredToken,
} from './api/client';
import { AdminCatalogPanel } from './components/AdminCatalogPanel';
import { CartDrawer } from './components/CartDrawer';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { KansoMark } from './components/KansoLogo';
import { LoginPage } from './components/LoginPage';
import { OrdersPanel } from './components/OrdersPanel';
import { ProductModal } from './components/ProductModal';
import type {
  AuditLogRecord,
  AuthUser,
  CartResponse,
  CurrencyRate,
  DiagnosticsResponse,
  OrderRecord,
  Product,
} from './types';

type ViewMode = 'shop' | 'orders' | 'admin' | 'ops';

const FALLBACK_CURRENCY: CurrencyRate = {
  code: 'USD',
  symbol: '$',
  rateFromUsd: 1,
  label: 'USD ($)',
};

const DEFAULT_CATEGORIES = [
  'accessories',
  'clothing',
  'tops',
  'footwear',
  'hair',
  'beauty',
  'decor',
  'home',
  'kitchen',
];

export function App() {
  const [view, setView] = useState<ViewMode>('shop');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [products, setProducts] = useState<Product[]>([]);
  const [knownCategories, setKnownCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [currencies, setCurrencies] = useState<CurrencyRate[]>([FALLBACK_CURRENCY]);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const [cart, setCart] = useState<CartResponse>({
    sessionId: getSessionId(),
    items: [],
    totalCount: 0,
    subtotalUsdCents: 0,
    shippingUsdCents: 0,
    totalUsdCents: 0,
  });
  const [cartOpen, setCartOpen] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [recommendations, setRecommendations] = useState<Product[]>([]);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [latestOrder, setLatestOrder] = useState<OrderRecord | null>(null);
  const [catalogDiagnostics, setCatalogDiagnostics] = useState<DiagnosticsResponse | null>(null);
  const [ordersDiagnostics, setOrdersDiagnostics] = useState<DiagnosticsResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activeCurrency = useMemo(
    () => currencies.find((c) => c.code === currencyCode) || currencies[0] || FALLBACK_CURRENCY,
    [currencies, currencyCode],
  );

  const filterCategories = useMemo(
    () => ['all', ...knownCategories],
    [knownCategories],
  );

  const restoreAuth = useCallback(async () => {
    try {
      const diag = await api.getDiagnostics().catch(() => null);
      if (diag) setCatalogDiagnostics(diag);

      if (getStoredToken()) {
        const profile = await api.me();
        setUser(profile);
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  const loadStoreData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [prods, cats, currs, currentCart, orderList, catDiag, ordDiag, logs] =
        await Promise.all([
          api.listProducts(searchQuery.trim() || undefined, selectedCategory),
          api.getCategories(),
          api.getCurrencies(),
          api.getCart(),
          api.listOrders(),
          api.getDiagnostics(),
          api.getOrdersDiagnostics().catch(() => null),
          api.listAuditLogs(25),
        ]);
      setProducts(prods);
      if (cats.length > 0) setKnownCategories(cats);
      setCurrencies(currs);
      setCart(currentCart);
      setOrders(orderList);
      setCatalogDiagnostics(catDiag);
      setOrdersDiagnostics(ordDiag);
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load store data');
    }
  }, [user, searchQuery, selectedCategory]);

  useEffect(() => {
    void restoreAuth();
  }, [restoreAuth]);

  useEffect(() => {
    if (user) {
      void loadStoreData();
    }
  }, [user, loadStoreData]);

  const handleOpenProduct = async (product: Product) => {
    setSelectedProduct(product);
    try {
      const details = await api.getProduct(product.id);
      setRecommendations(details.recommendations);
    } catch {
      setRecommendations([]);
    }
  };

  const handleAddToCart = async (productId: string, quantity = 1) => {
    setError(null);
    const updated = await api.addToCart(productId, quantity);
    setCart(updated);
    setToast('Added item to your bag');
    setTimeout(() => setToast(null), 2400);
  };

  const handleOrderPlaced = (order: OrderRecord) => {
    setCartOpen(false);
    setLatestOrder(order);
    setView('orders');
    void loadStoreData();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setView('shop');
    setLatestOrder(null);
    setCartOpen(false);
    setSelectedProduct(null);
  };

  const providerLabel = catalogDiagnostics?.cloud.activeProvider?.toUpperCase() || 'CLOUD';
  const endpointModeLabel = catalogDiagnostics?.cloud.identity?.endpointMode || 'emulator';
  const dbMode = catalogDiagnostics?.database.authMode?.toUpperCase() || 'PASSWORD';

  if (authChecking) {
    return (
      <div className="ks-login-shell">
        <main className="ks-login-stage" style={{ gridTemplateColumns: '1fr', maxWidth: 420 }}>
          <div className="ks-login-card" style={{ textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <KansoMark size={28} />
              <span className="ks-brand-name">Kanso Supply</span>
            </div>
            <p className="muted" style={{ margin: 0 }}>Verifying session...</p>
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        cloudProviderLabel={providerLabel}
        endpointModeLabel={endpointModeLabel}
        dbModeLabel={dbMode}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setView('shop');
        }}
      />
    );
  }

  return (
    <div className="ks-shell">
      <div className="ks-telemetry-bar">
        <div className="ks-telemetry-inner">
          <span className="mono">
            FREE DISPATCH OVER $75 · CLOUD OBJECT MEDIA &amp; RECEIPTS · 2 BACKEND SERVICES
          </span>
          <button
            type="button"
            className="ks-telemetry-btn"
            onClick={() => setView('ops')}
          >
            <span className="ks-dot" />
            CLOUD: {providerLabel} ({endpointModeLabel}) · DB_AUTH: {dbMode}
          </button>
        </div>
      </div>

      <header className="ks-header">
        <div className="ks-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ks-brand"
              onClick={() => setView('shop')}
              aria-label="Kanso Supply Home"
            >
              <KansoMark size={30} />
              <div className="ks-brand-text">
                <span className="ks-brand-name">Kanso Supply</span>
                <span className="ks-brand-sub">Cloud Commerce</span>
              </div>
            </button>

            <nav className="ks-nav" aria-label="Store navigation">
              <button
                type="button"
                className={`ks-nav-tab ${view === 'shop' ? 'active' : ''}`}
                onClick={() => setView('shop')}
              >
                Catalog
              </button>
              <button
                type="button"
                className={`ks-nav-tab ${view === 'orders' ? 'active' : ''}`}
                onClick={() => setView('orders')}
              >
                Orders ({orders.length})
              </button>
              <button
                type="button"
                className={`ks-nav-tab ${view === 'admin' ? 'active' : ''}`}
                onClick={() => setView('admin')}
              >
                Manage Products
              </button>
              <button
                type="button"
                className={`ks-nav-tab ${view === 'ops' ? 'active' : ''}`}
                onClick={() => setView('ops')}
              >
                Cloud IAM &amp; DB Ops
              </button>
            </nav>
          </div>

          <div className="ks-controls">
            <select
              className="ks-select-inline"
              aria-label="Currency selector"
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value)}
            >
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="badge badge-neutral">
                <User size={12} />
                {user.username} ({user.role})
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleLogout}
                title="Sign out"
              >
                <LogOut size={13} />
                Sign Out
              </button>
            </div>

            <button
              type="button"
              className="ks-cart-btn"
              onClick={() => setCartOpen(true)}
              aria-label="Open shopping cart"
            >
              <ShoppingCart size={15} />
              <span>Cart</span>
              <span className="ks-cart-count">{cart.totalCount}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="ks-main">
        {error && <div className="alert alert-error">{error}</div>}
        {toast && <div className="alert alert-success">{toast}</div>}

        {view === 'shop' && (
          <>
            <section className="ks-hero">
              <div className="ks-hero-copy">
                <div>
                  <div className="ks-eyebrow">SEASONAL EDITION // CLOUD-NATIVE RETAIL</div>
                  <h1 className="ks-hero-title">Functional everyday goods, backed by real IAM.</h1>
                  <p className="ks-hero-desc">
                    Browse curated apparel, homewares, and travel essentials. Every photo streams
                    from cloud object storage through <strong>catalog-service</strong>, while checkout reserves stock
                    and archives JSON receipts via <strong>orders-service</strong>.
                  </p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <a href="#catalog" className="btn btn-primary">
                      Shop Catalog ({products.length})
                    </a>
                    <button type="button" className="btn" onClick={() => setView('ops')}>
                      <ShieldCheck size={15} />
                      Inspect Cloud IAM &amp; DB
                    </button>
                  </div>
                </div>

                <div className="ks-hero-specs">
                  <div>
                    <div className="ks-spec-label">Architecture</div>
                    <div className="ks-spec-val">2 Microservices</div>
                  </div>
                  <div>
                    <div className="ks-spec-label">Object Storage</div>
                    <div className="ks-spec-val">{providerLabel} object storage (identity)</div>
                  </div>
                  <div>
                    <div className="ks-spec-label">PostgreSQL Auth</div>
                    <div className="ks-spec-val">{dbMode}</div>
                  </div>
                </div>
              </div>

              <div className="ks-hero-mosaic">
                <div className="ks-mosaic-cell">
                  <img src={getProductImageUrl('products/sunglasses.jpg')} alt="Sunglasses" />
                  <span className="ks-mosaic-tag">01 / ACCESSORIES</span>
                </div>
                <div className="ks-mosaic-cell">
                  <img src={getProductImageUrl('products/watch.jpg')} alt="Watch" />
                  <span className="ks-mosaic-tag">02 / TIMEPIECES</span>
                </div>
                <div className="ks-mosaic-cell">
                  <img src={getProductImageUrl('products/loafers.jpg')} alt="Loafers" />
                  <span className="ks-mosaic-tag">03 / FOOTWEAR</span>
                </div>
                <div className="ks-mosaic-cell">
                  <img src={getProductImageUrl('products/mug.jpg')} alt="Mug" />
                  <span className="ks-mosaic-tag">04 / KITCHEN</span>
                </div>
              </div>
            </section>

            <div id="catalog" className="ks-catalog-bar">
              <div>
                <div className="ks-eyebrow" style={{ marginBottom: 4 }}>INVENTORY INDEX</div>
                <h2 className="ks-section-title" style={{ textTransform: 'capitalize' }}>
                  {selectedCategory === 'all' ? 'All Goods' : selectedCategory} ({products.length})
                </h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <div className="ks-search">
                  <Search size={14} className="ks-search-icon" />
                  <input
                    type="search"
                    placeholder="Search catalog..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search products"
                  />
                </div>
                <div className="ks-pills">
                  {filterCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`ks-pill ${selectedCategory === cat ? 'active' : ''}`}
                      onClick={() => setSelectedCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {products.length === 0 ? (
              <div className="card">
                <p className="muted">No products match your search or category filter.</p>
              </div>
            ) : (
              <div className="ks-products-grid">
                {products.map((product, idx) => (
                  <article key={product.id} className="ks-product-card">
                    <div
                      className="ks-product-media"
                      onClick={() => void handleOpenProduct(product)}
                    >
                      <span className="ks-index-badge">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <img
                        src={getProductImageUrl(product.pictureKey)}
                        alt={product.name}
                        loading="lazy"
                      />
                    </div>
                    <div className="ks-product-body">
                      <div className="ks-product-meta">
                        <span>{product.sku}</span>
                        <span>{product.categories[0] || 'general'}</span>
                      </div>
                      <h3
                        className="ks-product-title"
                        onClick={() => void handleOpenProduct(product)}
                      >
                        {product.name}
                      </h3>
                      <p className="ks-product-desc">{product.description}</p>
                      <div className="ks-product-footer">
                        <span className="ks-price">
                          {formatMoney(product.priceUsdCents, activeCurrency)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-dark btn-sm"
                          onClick={() => void handleAddToCart(product.id, 1)}
                        >
                          <ShoppingBag size={13} />
                          Add to Cart
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <section className="ks-dispatch-banner">
              <div>
                <div className="ks-eyebrow" style={{ marginBottom: 4 }}>FULFILLMENT &amp; AUDIT</div>
                <strong style={{ fontSize: 16 }}>
                  Every checkout writes transactional orders to PostgreSQL and archives JSON receipts to cloud object storage.
                </strong>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => setSelectedCategory('kitchen')}
              >
                Filter Kitchen Goods
              </button>
            </section>
          </>
        )}

        {view === 'orders' && (
          <OrdersPanel
            orders={orders}
            currency={activeCurrency}
            latestOrder={latestOrder}
            onOrdersChanged={loadStoreData}
            onClearLatestOrder={() => setLatestOrder(null)}
          />
        )}

        {view === 'admin' && (
          <AdminCatalogPanel
            categories={knownCategories}
            products={products}
            currency={activeCurrency}
            user={user}
            onCatalogChanged={loadStoreData}
          />
        )}

        {view === 'ops' && (
          <DiagnosticsPanel
            catalogDiagnostics={catalogDiagnostics}
            ordersDiagnostics={ordersDiagnostics}
            auditLogs={auditLogs}
            onRefresh={loadStoreData}
          />
        )}
      </main>

      <footer className="ks-footer">
        <div className="ks-footer-inner">
          <div>
            <strong>Kanso Supply</strong> · Multi-Cloud IAM &amp; Dual-Auth PostgreSQL Practice Storefront
          </div>
          <div className="mono">
            session: {cart.sessionId} · provider: {providerLabel} · db: {dbMode}
          </div>
        </div>
      </footer>

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          recommendations={recommendations}
          currency={activeCurrency}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={handleAddToCart}
          onSelectProduct={(p) => void handleOpenProduct(p)}
        />
      )}

      {cartOpen && (
        <CartDrawer
          cart={cart}
          currency={activeCurrency}
          onClose={() => setCartOpen(false)}
          onRefresh={loadStoreData}
          onOrderPlaced={handleOrderPlaced}
        />
      )}
    </div>
  );
}

export default App;
