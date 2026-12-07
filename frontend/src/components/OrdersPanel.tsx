import { useState } from 'react';
import { Download, ExternalLink, PackageCheck, Trash2 } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import type { CurrencyRate, OrderRecord } from '../types';

interface Props {
  orders: OrderRecord[];
  currency: CurrencyRate;
  latestOrder: OrderRecord | null;
  onOrdersChanged: () => Promise<void>;
  onClearLatestOrder: () => void;
}

export function OrdersPanel({
  orders,
  currency,
  latestOrder,
  onOrdersChanged,
  onClearLatestOrder,
}: Props) {
  const [presigned, setPresigned] = useState<{ orderNumber: string; url: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePresign = async (orderId: string) => {
    setError(null);
    try {
      const res = await api.presignReceipt(orderId);
      setPresigned({ orderNumber: res.orderNumber, url: res.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to presign receipt');
    }
  };

  const handleDeleteOrder = async (order: OrderRecord) => {
    setDeletingId(order.id);
    setError(null);
    setNotice(null);
    try {
      await api.deleteOrder(order.id);
      if (latestOrder?.id === order.id) {
        onClearLatestOrder();
      }
      if (presigned?.orderNumber === order.orderNumber) {
        setPresigned(null);
      }
      setNotice(`Deleted order ${order.orderNumber} from PostgreSQL and removed its S3 receipt.`);
      await onOrdersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete order');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {latestOrder && (
        <div className="alert alert-success">
          <strong>Order Confirmed: {latestOrder.orderNumber}</strong> — Persisted in PostgreSQL and receipt archived to S3 ({latestOrder.receiptObjectKey}).
        </div>
      )}

      {notice && <div className="alert alert-info">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {presigned && (
        <div className="alert alert-info">
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            S3 Presigned Receipt URL for {presigned.orderNumber} (300s TTL)
          </div>
          <a href={presigned.url} target="_blank" rel="noreferrer" className="mono" style={{ wordBreak: 'break-all' }}>
            {presigned.url}
          </a>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <PackageCheck size={18} color="var(--accent)" />
            Order History &amp; S3 Receipts ({orders.length})
          </h2>
        </div>

        {orders.length === 0 ? (
          <p className="muted">No orders placed in this browser session yet. Add products to your cart and place an order!</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Processed By (IAM Role)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.orderNumber}</strong>
                      <div>
                        <span className="badge badge-green">{order.status}</span>
                      </div>
                    </td>
                    <td className="muted">{new Date(order.createdAt).toLocaleString()}</td>
                    <td>
                      {order.items.map((it) => (
                        <div key={it.id}>
                          {it.quantity} × {it.productName}
                        </div>
                      ))}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {formatMoney(order.totalCents, currency)}
                    </td>
                    <td className="mono">{order.processedByIamArn || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <a className="btn btn-sm" href={api.getReceiptDownloadUrl(order.id)}>
                          <Download size={13} />
                          Download JSON
                        </a>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handlePresign(order.id)}
                        >
                          <ExternalLink size={13} />
                          Presign S3
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={deletingId === order.id}
                          onClick={() => void handleDeleteOrder(order)}
                          aria-label={`Delete order ${order.orderNumber}`}
                        >
                          <Trash2 size={13} />
                          {deletingId === order.id ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
