# Azure Production Deployment with Terraform

This deployment runs the existing Kanso Supply frontend and NestJS services on Azure. Azure Front Door Premium provides the worldwide HTTPS entry point and WAF. The application origin, database, Blob Storage, and Key Vault use private networking; the catalog and orders services are internal-only Container Apps.

## What Terraform creates

- A VNet-integrated Azure Container Apps workload-profiles environment. Frontend ingress is reachable through an Azure Front Door Premium private origin; catalog and orders ingress are internal to the environment.
- A globally distributed Azure Front Door Premium profile, separate HTTPS endpoints for the website and signed receipt downloads, and a managed WAF policy in prevention mode.
- Azure Database for PostgreSQL Flexible Server with private VNet integration, TLS required, zone-redundant high availability, and geo-redundant backups.
- A private Blob Storage account/container with public access and shared-key authorization disabled. Container Apps access it through managed identities and private DNS.
- A Key Vault with purge protection, soft delete, RBAC, a private endpoint, and a default-deny firewall. The single public management exception is the Terraform operator's supplied IPv4 CIDR (normally `/32`).
- Separate user-assigned managed identities for the catalog, orders, frontend, DB bootstrap job, and GitHub Actions. Applications receive only their required Blob or Key Vault roles. GitHub Actions uses OIDC federation, not a client secret.
- Random database, JWT, and demo-user passwords. They are saved as Key Vault secrets and referenced by Container Apps; Terraform does not output secret values.
- A manual Azure Container Apps Job that creates the limited `app_user` PostgreSQL role, applies Prisma migrations, and seeds the initial catalog.

The Container Registry endpoint is publicly routable but has its admin account disabled and requires Entra/RBAC authorization. GitHub Actions has `AcrPush`; app identities have `AcrPull`. Making ACR private requires a VNet-connected/self-hosted image-publishing runner.

## Requirements

- An Azure subscription, Azure CLI, Terraform 1.8+, Docker, and access to the project GitHub repository.
- Azure permissions to create the listed resources and role assignments. The Terraform identity needs resource creation permissions plus permission to assign Azure roles; `Owner` at the deployment resource-group scope is the simplest bootstrap role.
- A stable Terraform operator public IPv4 address in CIDR notation, preferably a single `/32`.
- The project repository name in `owner/repository` format.
- The Microsoft resource providers `Microsoft.App`, `Microsoft.Cdn`, `Microsoft.DBforPostgreSQL`, `Microsoft.KeyVault`, `Microsoft.ContainerRegistry`, `Microsoft.Storage`, and `Microsoft.OperationalInsights` registered for the subscription. In particular, Front Door private origins require `Microsoft.Cdn`.

## 1. Prepare encrypted remote Terraform state

Terraform state contains generated database and signing secrets even though Terraform marks them sensitive. Do not commit state, plan files, or a real `.tfvars` file. Before initializing this deployment, create a dedicated Azure Storage account and Blob container for remote state. Enable storage encryption, blob versioning, and soft delete; restrict the state account to the Terraform runner and use Entra authentication. Grant the Terraform identity `Storage Blob Data Contributor` on the state container.

Run Terraform from a host that can reach the state account and the Key Vault operator allowlist. Configure the backend:

```bash
cd infra/azure
az login
az account set --subscription "<subscription-id>"

terraform init \
  -backend-config="resource_group_name=<state-resource-group>" \
  -backend-config="storage_account_name=<state-storage-account>" \
  -backend-config="container_name=<state-container>" \
  -backend-config="key=kanso-supply/production.tfstate" \
  -backend-config="use_azuread_auth=true"
```

The state storage account must exist before this step; it is intentionally separate from the application Terraform state.

## 2. Configure and review the deployment

Register the Azure resource providers, then make a private variable file from the example:

```bash
az provider register --namespace Microsoft.Cdn
az provider register --namespace Microsoft.App
az provider register --namespace Microsoft.DBforPostgreSQL
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars` and replace the example IP and repository with your actual operator egress CIDR and GitHub `owner/repository`. Keep this file private. If the operator's public IP changes, update `terraform_operator_ip` and apply again before running Terraform.

Review the full plan before provisioning. The Front Door Premium tier, PostgreSQL General Purpose SKU, zone-redundant database standby, and private endpoints incur Azure charges:

```bash
terraform fmt -check
terraform validate
terraform plan -out=tfplan
terraform show tfplan
```

Apply only after reviewing the plan and its expected cost:

```bash
terraform apply tfplan
```

Run the apply from a network that can access the Key Vault public endpoint from the exact `terraform_operator_ip` allowlist. Application workloads resolve and use Key Vault over its private endpoint. Allow time for Azure RBAC propagation; if Key Vault secret creation reports an authorization error, wait and re-run `terraform apply`.

## 3. Approve Azure Front Door private origins

Azure Front Door creates private-origin connection requests for the Container Apps environment and Blob Storage. They are pending until approved. Get the resource IDs:

```bash
resource_group="$(terraform output -raw resource_group_name)"
environment_name="$(terraform output -raw container_app_environment_name)"
storage_account="$(terraform output -raw storage_account_name)"

environment_id="$(az containerapp env show \
  --name "$environment_name" \
  --resource-group "$resource_group" \
  --query id --output tsv)"
storage_id="$(az storage account show \
  --name "$storage_account" \
  --resource-group "$resource_group" \
  --query id --output tsv)"
```

List pending requests and approve each Front Door request after verifying its description:

```bash
az network private-endpoint-connection list --id "$environment_id" \
  --query "[?properties.privateLinkServiceConnectionState.status=='Pending'].id" \
  --output tsv
az network private-endpoint-connection list --id "$storage_id" \
  --query "[?properties.privateLinkServiceConnectionState.status=='Pending'].id" \
  --output tsv

az network private-endpoint-connection approve \
  --id "<verified-pending-connection-id>" \
  --description "Approve Azure Front Door Premium private origin"
```

Repeat the approval command for the verified Container Apps and Blob Storage connections. Front Door may create more than one connection request. Do not approve unrelated requests.

## 4. Configure GitHub OIDC publishing

Terraform creates a user-assigned identity federated to the selected GitHub repository and branch. Copy the non-secret outputs into **GitHub repository variables** (not secrets):

| Repository variable | Terraform output / value |
| --- | --- |
| `AZURE_CLIENT_ID` | `github_actions_client_id` |
| `AZURE_TENANT_ID` | `azure_tenant_id` |
| `AZURE_SUBSCRIPTION_ID` | `azure_subscription_id` |
| `AZURE_RESOURCE_GROUP` | `resource_group_name` |
| `AZURE_ACR_NAME` | `container_registry_name` |
| `AZURE_CATALOG_APP` | `catalog_container_app_name` |
| `AZURE_ORDERS_APP` | `orders_container_app_name` |
| `AZURE_FRONTEND_APP` | `frontend_container_app_name` |
| `AZURE_DB_BOOTSTRAP_JOB` | `database_bootstrap_job_name` |

Use `gh variable set NAME --body VALUE --repo owner/repository` for each value, or enter them in the repository's **Settings → Secrets and variables → Actions → Variables** page. No Azure client secret is needed. The federated identity only trusts the configured branch; update the Terraform `github_branch` and apply if your release branch changes.

Run **Actions → Deploy to Azure → Run workflow** against that branch. The workflow builds and pushes the backend/frontend images, runs the DB bootstrap/migration job, then updates the three Container Apps. Later pushes to `main` that touch `backend/**` or `frontend/**` run the same flow automatically. The old AWS deploy workflows are now manual-only to prevent accidental dual-cloud releases.

## 5. Verify the deployment

After the Front Door private connections are approved and the first deployment has completed:

```bash
terraform output -raw website_url
```

Open that URL. It is a global Azure Front Door hostname with managed HTTPS; a custom domain and DNS record are not created by this configuration. The Front Door endpoint hostname is the default public URL.

Initial catalog and demo users are created by the protected database job. The admin password is generated randomly and stored in Key Vault. Retrieve it only from an authorized, secure terminal:

```bash
vault_name="$(terraform output -raw key_vault_name)"
az keyvault secret show \
  --vault-name "$vault_name" \
  --name seed-admin-password \
  --query value \
  --output tsv
```

Sign in as `admin` with that password. The shopper demo account is `shopper`; its random password is stored as `seed-shopper-password`. Do not paste either password into chat, source control, build logs, or GitHub variables.

## Security and operations notes

- PostgreSQL has no public endpoint. Its network is delegated to a private VNet subnet; app-to-database traffic uses TLS with certificate validation.
- Catalog and orders have internal Container Apps ingress only. Frontend-to-backend requests use HTTPS and certificate verification. Orders-to-catalog calls use the private Container Apps FQDN over HTTPS.
- Blob Storage denies public access and shared-key authentication. App identities use scoped data-plane roles; Front Door reaches the private Blob origin only for short-lived, read-only receipt SAS links.
- Key Vault denies public requests except from the configured Terraform operator CIDR. Workloads access secrets through private networking and individual managed identities.
- The Terraform database-bootstrap job is the only workload with access to the PostgreSQL administrator secret. Normal services receive only the generated `app_user` credential.
- The global Front Door edge does not make the origin/database multi-region. This configuration deploys the application and database in one Azure region; database zone redundancy and geo-redundant backups do not provide automatic regional application failover.
- Use Azure Monitor/Log Analytics, alerts, restore drills, rate limits, and a custom-domain certificate/DNS process appropriate to your production requirements. Front Door WAF managed rules are enabled in prevention mode.
- Review Azure pricing before applying. Front Door Premium, private endpoints, and PostgreSQL HA have ongoing charges. `terraform destroy` does not immediately purge the soft-deleted Key Vault; purge protection intentionally prevents immediate vault-name reuse.
- The legacy AWS implementation remains available for local development. GCP is still a scaffold.

## Removal

When the deployment is no longer required, remove the application resources from the deployment directory after confirming the target workspace and plan:

```bash
terraform plan -destroy
terraform destroy
```

Keep the separate remote state account until the application state is no longer needed. Key Vault soft delete and purge protection apply after removal.
