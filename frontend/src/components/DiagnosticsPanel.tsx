import { useState } from 'react';
import { Database, HardDrive, KeyRound, Layers, Server, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import type { AuditLogRecord, DbIamTokenTestResponse, DiagnosticsResponse } from '../types';

interface Props {
  catalogDiagnostics: DiagnosticsResponse | null;
  ordersDiagnostics: DiagnosticsResponse | null;
  auditLogs: AuditLogRecord[];
  onRefresh: () => Promise<void>;
}

export function DiagnosticsPanel({
  catalogDiagnostics,
  ordersDiagnostics,
  auditLogs,
  onRefresh,
}: Props) {
  const [tokenResult, setTokenResult] = useState<DbIamTokenTestResponse | null>(null);
  const [testingTarget, setTestingTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!catalogDiagnostics) {
    return <div className="card">Loading Cloud IAM diagnostics...</div>;
  }

  const handleTestIamToken = async (target: 'catalog' | 'orders') => {
    setTestingTarget(target);
    setError(null);
    try {
      const res =
        target === 'catalog'
          ? await api.testDbIamToken()
          : await api.testOrdersDbIamToken();
      setTokenResult(res);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate DB IAM token');
    } finally {
      setTestingTarget(null);
    }
  };

  const servicesList = [
    { key: 'catalog' as const, label: 'catalog-service (:3001)', data: catalogDiagnostics },
    ...(ordersDiagnostics
      ? [{ key: 'orders' as const, label: 'orders-service (:3002)', data: ordersDiagnostics }]
      : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid-2">
        {servicesList.map(({ key, label, data }) => (
          <div key={key} className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Server size={18} color="var(--accent)" />
                {label}
              </h2>
              <span className={`badge ${data.database.healthy && data.storage.healthy ? 'badge-green' : 'badge-red'}`}>
                {data.database.healthy && data.storage.healthy ? 'Healthy' : 'Degraded'}
              </span>
            </div>

            <div className="kv-list" style={{ marginBottom: 14 }}>
              <div className="kv-row">
                <span className="kv-label">Cloud IAM Identity</span>
                <span className="kv-value">
                  {data.cloud.identity?.arnOrResourceId || data.cloud.identityError || 'unresolved'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Credential Source</span>
                <span className="kv-value">{data.cloud.identity?.credentialSource || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Endpoint</span>
                <span className="kv-value">
                  {data.cloud.identity?.endpointMode} ({data.cloud.identity?.endpointUrl || 'cloud'})
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">PostgreSQL ({data.database.authMode.toUpperCase()})</span>
                <span className="kv-value">
                  {data.database.user}@{data.database.host}:{data.database.port}/{data.database.database} ({data.database.latencyMs ?? 0}ms)
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">S3 Bucket</span>
                <span className="kv-value">
                  {data.storage.bucket} ({data.storage.healthy ? 'Ready' : 'Error'})
                </span>
              </div>
              {data.database.iamTokenDiagnostics && (
                <div className="kv-row">
                  <span className="kv-label">IAM Tokens Minted</span>
                  <span className="kv-value">{data.database.iamTokenDiagnostics.generationCount}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-dark btn-sm"
              style={{ width: '100%' }}
              onClick={() => void handleTestIamToken(key)}
              disabled={testingTarget !== null}
            >
              <KeyRound size={14} />
              {testingTarget === key
                ? 'Signing IAM DB Token...'
                : `Test RDS IAM DB Token (${key}-service)`}
            </button>
          </div>
        ))}
      </div>

      {tokenResult && (
        <div className="alert alert-info" style={{ marginBottom: 0 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            Signed {tokenResult.provider.toUpperCase()} RDS IAM Token ({tokenResult.cached ? 'cached' : 'fresh'}) for {tokenResult.targetUser}@{tokenResult.targetHost}
          </div>
          <div className="mono" style={{ wordBreak: 'break-all', marginBottom: 4 }}>
            {tokenResult.tokenPreview}
          </div>
          <div style={{ fontSize: 12 }}>{tokenResult.note}</div>
        </div>
      )}

      <div className="grid-3">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <ShieldCheck size={18} color="var(--accent)" />
              Active Cloud Provider
            </h2>
            <span className="badge badge-accent">{catalogDiagnostics.cloud.activeProvider.toUpperCase()}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
            Both <strong>catalog-service</strong> and <strong>orders-service</strong> resolve IAM
            roles independently via STS, read/write S3 assets &amp; order receipts, and connect to
            PostgreSQL using either password or RDS IAM tokens.
          </p>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Database size={18} color="var(--pine)" />
              Database Auth Modes
            </h2>
            <span className="badge badge-green">Dual Mode</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
            Configured via <span className="mono">DB_AUTH_MODE=password|iam</span>. In{' '}
            <span className="mono">iam</span> mode, <span className="mono">pg.Pool</span> mints
            and caches 15-minute AWS RDS SigV4 tokens via <span className="mono">@aws-sdk/rds-signer</span>.
          </p>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <HardDrive size={18} color="var(--amber)" />
              S3 Media &amp; Receipts
            </h2>
            <span className="badge badge-green">IAM Role</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
            Product photos in <span className="mono">products/</span> are served from{' '}
            <span className="mono">{catalogDiagnostics.storage.bucket}</span> by{' '}
            <strong>catalog-service</strong>, and order receipts in{' '}
            <span className="mono">receipts/</span> are archived by <strong>orders-service</strong>.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Layers size={18} color="var(--accent)" />
            Plug-and-Play Cloud Provider Registry
          </h2>
          <span className="muted mono" style={{ fontSize: 12 }}>
            CLOUD_PROVIDER=aws|azure|gcp
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cloud</th>
                <th>Status</th>
                <th>IAM &amp; DB Mechanism</th>
                <th>Local Emulator</th>
              </tr>
            </thead>
            <tbody>
              {catalogDiagnostics.cloud.supportedProviders.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 700 }}>{p.id.toUpperCase()}</td>
                  <td>
                    <span className={`badge ${p.status === 'implemented' ? 'badge-green' : 'badge-neutral'}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="mono">
                    {p.id === 'aws' && 'EKS IRSA / ECS Task Role / EC2 IMDSv2 / STS AssumeRole + RDS Signer'}
                    {p.id === 'azure' && 'DefaultAzureCredential (AKS Workload / Managed Identity + Entra DB)'}
                    {p.id === 'gcp' && 'GoogleAuth (GKE Workload Identity / Cloud Run SA + Cloud SQL IAM)'}
                  </td>
                  <td className="muted">{p.emulator}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recent Cloud &amp; Storefront Audit Trail ({auditLogs.length})</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
              PostgreSQL <span className="mono">AuditLog</span> recording storefront actions (logins, product uploads, orders, DB IAM token checks) alongside the exact IAM Role ARN and DB auth mode that executed them.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Actor Identity (IAM)</th>
                <th>Cloud / DB Mode</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td>
                    <span className="badge badge-neutral">{log.action}</span>
                  </td>
                  <td className="mono">{log.resourceType}</td>
                  <td className="mono">{log.actorIdentity}</td>
                  <td>
                    <span className="badge badge-accent">{log.cloudProvider}</span>{' '}
                    <span className={`badge ${log.dbAuthMode === 'iam' ? 'badge-green' : 'badge-amber'}`}>
                      db:{log.dbAuthMode}
                    </span>
                  </td>
                  <td className="mono muted">
                    {log.metadata ? JSON.stringify(log.metadata) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
