data "azurerm_client_config" "current" {}

resource "random_string" "suffix" {
  length  = 6
  lower   = true
  upper   = false
  numeric = true
  special = false
}

resource "random_password" "database_admin" {
  length           = 40
  special          = true
  override_special = "-_#@%+"
}

resource "random_password" "database_app" {
  length           = 40
  special          = true
  override_special = "-_#@%+"
}

resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "seed_admin" {
  length           = 32
  special          = true
  override_special = "-_#@%+"
}

resource "random_password" "seed_shopper" {
  length           = 32
  special          = true
  override_special = "-_#@%+"
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${var.name_prefix}-${random_string.suffix.result}"
  location = var.location
}

resource "azurerm_log_analytics_workspace" "main" {
  name                = "law-${var.name_prefix}-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-${var.name_prefix}-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  address_space       = ["10.40.0.0/16"]
}

resource "azurerm_subnet" "container_apps" {
  name                 = "snet-container-apps"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.40.0.0/23"]

  delegation {
    name = "container-apps"
    service_delegation {
      name    = "Microsoft.App/environments"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}

resource "azurerm_subnet" "postgres" {
  name                 = "snet-postgres"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.40.2.0/28"]

  delegation {
    name = "postgres-flexible-server"
    service_delegation {
      name = "Microsoft.DBforPostgreSQL/flexibleServers"
      actions = [
        "Microsoft.Network/virtualNetworks/subnets/join/action",
      ]
    }
  }
}

resource "azurerm_subnet" "private_endpoints" {
  name                 = "snet-private-endpoints"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.40.3.0/24"]
}

resource "azurerm_private_dns_zone" "postgres" {
  name                = "private.postgres.database.azure.com"
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_private_dns_zone_virtual_network_link" "postgres" {
  name                  = "postgres-vnet-link"
  resource_group_name   = azurerm_resource_group.main.name
  private_dns_zone_name = azurerm_private_dns_zone.postgres.name
  virtual_network_id    = azurerm_virtual_network.main.id
}

resource "azurerm_private_dns_zone" "key_vault" {
  name                = "privatelink.vaultcore.azure.net"
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_private_dns_zone_virtual_network_link" "key_vault" {
  name                  = "key-vault-vnet-link"
  resource_group_name   = azurerm_resource_group.main.name
  private_dns_zone_name = azurerm_private_dns_zone.key_vault.name
  virtual_network_id    = azurerm_virtual_network.main.id
}

resource "azurerm_private_dns_zone" "blob" {
  name                = "privatelink.blob.core.windows.net"
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_private_dns_zone_virtual_network_link" "blob" {
  name                  = "blob-vnet-link"
  resource_group_name   = azurerm_resource_group.main.name
  private_dns_zone_name = azurerm_private_dns_zone.blob.name
  virtual_network_id    = azurerm_virtual_network.main.id
}

resource "azurerm_container_app_environment" "main" {
  name                           = "cae-${var.name_prefix}-${random_string.suffix.result}"
  location                       = azurerm_resource_group.main.location
  resource_group_name            = azurerm_resource_group.main.name
  log_analytics_workspace_id     = azurerm_log_analytics_workspace.main.id
  infrastructure_subnet_id       = azurerm_subnet.container_apps.id
  internal_load_balancer_enabled = false
  public_network_access          = "Disabled"
  zone_redundancy_enabled        = true

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
    minimum_count         = 0
    maximum_count         = 10
  }
}

resource "azurerm_postgresql_flexible_server" "main" {
  name                          = "pg-${var.name_prefix}-${random_string.suffix.result}"
  location                      = azurerm_resource_group.main.location
  resource_group_name           = azurerm_resource_group.main.name
  version                       = "16"
  delegated_subnet_id           = azurerm_subnet.postgres.id
  private_dns_zone_id           = azurerm_private_dns_zone.postgres.id
  public_network_access_enabled = false
  administrator_login           = var.db_admin_username
  administrator_password        = random_password.database_admin.result
  sku_name                      = "GP_Standard_D2s_v3"
  storage_mb                    = 32768
  auto_grow_enabled             = true
  backup_retention_days         = 14
  geo_redundant_backup_enabled  = true
  zone                          = "1"

  authentication {
    active_directory_auth_enabled = false
    password_auth_enabled         = true
  }

  high_availability {
    mode                      = "ZoneRedundant"
    standby_availability_zone = "2"
  }

  depends_on = [azurerm_private_dns_zone_virtual_network_link.postgres]
}

resource "azurerm_postgresql_flexible_server_database" "main" {
  name      = var.database_name
  server_id = azurerm_postgresql_flexible_server.main.id
  collation = "en_US.utf8"
  charset   = "UTF8"
}

resource "azurerm_postgresql_flexible_server_configuration" "require_tls" {
  name      = "require_secure_transport"
  server_id = azurerm_postgresql_flexible_server.main.id
  value     = "on"
}

resource "azurerm_storage_account" "assets" {
  name                            = "st${var.name_prefix}${random_string.suffix.result}"
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_tier                    = "Standard"
  account_replication_type        = "ZRS"
  account_kind                    = "StorageV2"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  public_network_access_enabled   = false
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = false
  blob_properties {
    versioning_enabled = true
    delete_retention_policy {
      days = 14
    }
    container_delete_retention_policy {
      days = 14
    }
  }
}

resource "azurerm_storage_container" "assets" {
  name                  = "assets"
  storage_account_id    = azurerm_storage_account.assets.id
  container_access_type = "private"
}

resource "azurerm_private_endpoint" "storage_blob" {
  name                = "pe-storage-blob"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  subnet_id           = azurerm_subnet.private_endpoints.id

  private_service_connection {
    name                           = "storage-blob-connection"
    private_connection_resource_id = azurerm_storage_account.assets.id
    subresource_names              = ["blob"]
    is_manual_connection           = false
  }

  private_dns_zone_group {
    name                 = "blob-dns"
    private_dns_zone_ids = [azurerm_private_dns_zone.blob.id]
  }
}

resource "azurerm_key_vault" "main" {
  name                          = "kv-${var.name_prefix}-${random_string.suffix.result}"
  location                      = azurerm_resource_group.main.location
  resource_group_name           = azurerm_resource_group.main.name
  tenant_id                     = data.azurerm_client_config.current.tenant_id
  sku_name                      = "standard"
  rbac_authorization_enabled    = true
  public_network_access_enabled = true
  soft_delete_retention_days    = 90
  purge_protection_enabled      = true

  network_acls {
    bypass         = "None"
    default_action = "Deny"
    ip_rules       = [var.terraform_operator_ip]
  }
}

resource "azurerm_private_endpoint" "key_vault" {
  name                = "pe-key-vault"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  subnet_id           = azurerm_subnet.private_endpoints.id

  private_service_connection {
    name                           = "key-vault-connection"
    private_connection_resource_id = azurerm_key_vault.main.id
    subresource_names              = ["vault"]
    is_manual_connection           = false
  }

  private_dns_zone_group {
    name                 = "key-vault-dns"
    private_dns_zone_ids = [azurerm_private_dns_zone.key_vault.id]
  }
}

resource "azurerm_role_assignment" "terraform_key_vault_secrets" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_key_vault_secret" "database_admin_password" {
  name         = "database-admin-password"
  value        = random_password.database_admin.result
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.terraform_key_vault_secrets, azurerm_private_endpoint.key_vault]
}

resource "azurerm_key_vault_secret" "database_app_password" {
  name         = "database-app-password"
  value        = random_password.database_app.result
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.terraform_key_vault_secrets, azurerm_private_endpoint.key_vault]
}

resource "azurerm_key_vault_secret" "jwt_secret" {
  name         = "jwt-secret"
  value        = random_password.jwt.result
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.terraform_key_vault_secrets, azurerm_private_endpoint.key_vault]
}

resource "azurerm_key_vault_secret" "seed_admin_password" {
  name         = "seed-admin-password"
  value        = random_password.seed_admin.result
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.terraform_key_vault_secrets, azurerm_private_endpoint.key_vault]
}

resource "azurerm_key_vault_secret" "seed_shopper_password" {
  name         = "seed-shopper-password"
  value        = random_password.seed_shopper.result
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.terraform_key_vault_secrets, azurerm_private_endpoint.key_vault]
}

resource "azurerm_container_registry" "main" {
  name                          = "cr${var.name_prefix}${random_string.suffix.result}"
  resource_group_name           = azurerm_resource_group.main.name
  location                      = azurerm_resource_group.main.location
  sku                           = "Premium"
  admin_enabled                 = false
  public_network_access_enabled = true
}

resource "azurerm_user_assigned_identity" "catalog" {
  name                = "id-catalog-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_user_assigned_identity" "orders" {
  name                = "id-orders-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_user_assigned_identity" "frontend" {
  name                = "id-frontend-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_user_assigned_identity" "database_job" {
  name                = "id-db-job-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_user_assigned_identity" "github_actions" {
  name                = "id-github-actions-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_federated_identity_credential" "github_actions" {
  name                = "github-${var.github_branch}"
  resource_group_name = azurerm_resource_group.main.name
  parent_id           = azurerm_user_assigned_identity.github_actions.id
  audience            = ["api://AzureADTokenExchange"]
  issuer              = "https://token.actions.githubusercontent.com"
  subject             = "repo:${var.github_repository}:ref:refs/heads/${var.github_branch}"
}

resource "azurerm_role_assignment" "github_acr_push" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPush"
  principal_id         = azurerm_user_assigned_identity.github_actions.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "github_container_apps" {
  scope                = azurerm_resource_group.main.id
  role_definition_name = "Container Apps Contributor"
  principal_id         = azurerm_user_assigned_identity.github_actions.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "catalog_acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.catalog.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "orders_acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.orders.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "frontend_acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.frontend.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "database_job_acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.database_job.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "catalog_blob_access" {
  scope                = "${azurerm_storage_account.assets.id}/blobServices/default/containers/${azurerm_storage_container.assets.name}"
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.catalog.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "orders_blob_access" {
  scope                = "${azurerm_storage_account.assets.id}/blobServices/default/containers/${azurerm_storage_container.assets.name}"
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.orders.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "orders_blob_delegator" {
  scope                = azurerm_storage_account.assets.id
  role_definition_name = "Storage Blob Delegator"
  principal_id         = azurerm_user_assigned_identity.orders.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "catalog_db_secret" {
  scope                = azurerm_key_vault_secret.database_app_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.catalog.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "catalog_jwt_secret" {
  scope                = azurerm_key_vault_secret.jwt_secret.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.catalog.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "orders_db_secret" {
  scope                = azurerm_key_vault_secret.database_app_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.orders.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "orders_jwt_secret" {
  scope                = azurerm_key_vault_secret.jwt_secret.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.orders.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "database_job_admin_secret" {
  scope                = azurerm_key_vault_secret.database_admin_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.database_job.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "database_job_app_secret" {
  scope                = azurerm_key_vault_secret.database_app_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.database_job.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "database_job_seed_admin_secret" {
  scope                = azurerm_key_vault_secret.seed_admin_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.database_job.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "database_job_seed_shopper_secret" {
  scope                = azurerm_key_vault_secret.seed_shopper_password.versionless_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.database_job.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_container_app" "catalog" {
  name                         = "ca-catalog-${random_string.suffix.result}"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.catalog.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.catalog.id
  }

  secret {
    name                = "db-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_app_password.versionless_id
    identity            = azurerm_user_assigned_identity.catalog.id
  }
  secret {
    name                = "jwt-secret"
    key_vault_secret_id = azurerm_key_vault_secret.jwt_secret.versionless_id
    identity            = azurerm_user_assigned_identity.catalog.id
  }
  template {
    min_replicas = 1
    max_replicas = 10
    container {
      name   = "catalog-service"
      image  = "mcr.microsoft.com/azuredocs/containerapps-helloworld:latest"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "SERVICE_NAME"
        value = "catalog-service"
      }
      env {
        name  = "SERVICE_ENTRYPOINT"
        value = "dist/src/main-catalog.js"
      }
      env {
        name  = "PORT"
        value = "3001"
      }
      env {
        name  = "CLOUD_PROVIDER"
        value = "azure"
      }
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.catalog.client_id
      }
      env {
        name  = "AZURE_STORAGE_ACCOUNT"
        value = azurerm_storage_account.assets.name
      }
      env {
        name  = "AZURE_STORAGE_CONTAINER"
        value = azurerm_storage_container.assets.name
      }
      env {
        name  = "STORAGE_BUCKET"
        value = azurerm_storage_container.assets.name
      }
      env {
        name  = "DB_AUTH_MODE"
        value = "password"
      }
      env {
        name  = "DB_HOST"
        value = azurerm_postgresql_flexible_server.main.fqdn
      }
      env {
        name  = "DB_PORT"
        value = "5432"
      }
      env {
        name  = "DB_NAME"
        value = var.database_name
      }
      env {
        name  = "DB_USER"
        value = "app_user"
      }
      env {
        name  = "DB_SSL_MODE"
        value = "require"
      }
      env {
        name        = "DB_PASSWORD"
        secret_name = "db-password"
      }
      env {
        name        = "JWT_SECRET"
        secret_name = "jwt-secret"
      }
      env {
        name  = "CORS_ORIGIN"
        value = var.cors_origin
      }
      env {
        name  = "RUN_MIGRATIONS"
        value = "false"
      }
      env {
        name  = "RUN_DB_SEED"
        value = "false"
      }
      env {
        name  = "AZURE_EMULATOR_INIT"
        value = "false"
      }
    }
  }

  ingress {
    external_enabled           = false
    target_port                = 3001
    transport                  = "auto"
    allow_insecure_connections = false
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }

  depends_on = [
    azurerm_role_assignment.catalog_acr_pull,
    azurerm_role_assignment.catalog_blob_access,
    azurerm_role_assignment.catalog_db_secret,
    azurerm_role_assignment.catalog_jwt_secret,
    azurerm_private_dns_zone_virtual_network_link.blob,
    azurerm_private_dns_zone_virtual_network_link.key_vault,
  ]
}

resource "azurerm_container_app" "orders" {
  name                         = "ca-orders-${random_string.suffix.result}"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.orders.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.orders.id
  }

  secret {
    name                = "db-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_app_password.versionless_id
    identity            = azurerm_user_assigned_identity.orders.id
  }
  secret {
    name                = "jwt-secret"
    key_vault_secret_id = azurerm_key_vault_secret.jwt_secret.versionless_id
    identity            = azurerm_user_assigned_identity.orders.id
  }

  template {
    min_replicas = 1
    max_replicas = 10
    container {
      name   = "orders-service"
      image  = "mcr.microsoft.com/azuredocs/containerapps-helloworld:latest"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "SERVICE_NAME"
        value = "orders-service"
      }
      env {
        name  = "SERVICE_ENTRYPOINT"
        value = "dist/src/main-orders.js"
      }
      env {
        name  = "PORT"
        value = "3002"
      }
      env {
        name  = "CLOUD_PROVIDER"
        value = "azure"
      }
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.orders.client_id
      }
      env {
        name  = "AZURE_STORAGE_ACCOUNT"
        value = azurerm_storage_account.assets.name
      }
      env {
        name  = "AZURE_STORAGE_CONTAINER"
        value = azurerm_storage_container.assets.name
      }
      env {
        name  = "AZURE_STORAGE_PUBLIC_ENDPOINT"
        value = "https://${azurerm_cdn_frontdoor_endpoint.storage.host_name}"
      }
      env {
        name  = "STORAGE_BUCKET"
        value = azurerm_storage_container.assets.name
      }
      env {
        name  = "DB_AUTH_MODE"
        value = "password"
      }
      env {
        name  = "DB_HOST"
        value = azurerm_postgresql_flexible_server.main.fqdn
      }
      env {
        name  = "DB_PORT"
        value = "5432"
      }
      env {
        name  = "DB_NAME"
        value = var.database_name
      }
      env {
        name  = "DB_USER"
        value = "app_user"
      }
      env {
        name  = "DB_SSL_MODE"
        value = "require"
      }
      env {
        name        = "DB_PASSWORD"
        secret_name = "db-password"
      }
      env {
        name        = "JWT_SECRET"
        secret_name = "jwt-secret"
      }
      env {
        name  = "CATALOG_SERVICE_URL"
        value = "https://${azurerm_container_app.catalog.latest_revision_fqdn}"
      }
      env {
        name  = "CORS_ORIGIN"
        value = var.cors_origin
      }
      env {
        name  = "RUN_MIGRATIONS"
        value = "false"
      }
      env {
        name  = "RUN_DB_SEED"
        value = "false"
      }
    }
  }

  ingress {
    external_enabled           = false
    target_port                = 3002
    transport                  = "auto"
    allow_insecure_connections = false
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }

  depends_on = [
    azurerm_role_assignment.orders_acr_pull,
    azurerm_role_assignment.orders_blob_access,
    azurerm_role_assignment.orders_blob_delegator,
    azurerm_role_assignment.orders_db_secret,
    azurerm_role_assignment.orders_jwt_secret,
    azurerm_private_dns_zone_virtual_network_link.blob,
    azurerm_private_dns_zone_virtual_network_link.key_vault,
  ]
}

resource "azurerm_container_app" "frontend" {
  name                         = "ca-frontend-${random_string.suffix.result}"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.frontend.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.frontend.id
  }

  template {
    min_replicas = 2
    max_replicas = 10
    container {
      name   = "frontend"
      image  = "mcr.microsoft.com/azuredocs/containerapps-helloworld:latest"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "CATALOG_SERVICE_URL"
        value = "https://${azurerm_container_app.catalog.latest_revision_fqdn}"
      }
      env {
        name  = "ORDERS_SERVICE_URL"
        value = "https://${azurerm_container_app.orders.latest_revision_fqdn}"
      }
    }
  }

  ingress {
    external_enabled           = true
    target_port                = 80
    transport                  = "auto"
    allow_insecure_connections = false
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }

  depends_on = [azurerm_role_assignment.frontend_acr_pull]
}

resource "azurerm_container_app_job" "database_bootstrap" {
  name                         = "job-db-bootstrap-${random_string.suffix.result}"
  location                     = azurerm_resource_group.main.location
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azurerm_container_app_environment.main.id
  replica_timeout_in_seconds   = 1800
  replica_retry_limit          = 1
  manual_trigger_config {
    parallelism              = 1
    replica_completion_count = 1
  }

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.database_job.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.database_job.id
  }

  secret {
    name                = "database-admin-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_admin_password.versionless_id
    identity            = azurerm_user_assigned_identity.database_job.id
  }
  secret {
    name                = "database-app-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_app_password.versionless_id
    identity            = azurerm_user_assigned_identity.database_job.id
  }
  secret {
    name                = "seed-admin-password"
    key_vault_secret_id = azurerm_key_vault_secret.seed_admin_password.versionless_id
    identity            = azurerm_user_assigned_identity.database_job.id
  }
  secret {
    name                = "seed-shopper-password"
    key_vault_secret_id = azurerm_key_vault_secret.seed_shopper_password.versionless_id
    identity            = azurerm_user_assigned_identity.database_job.id
  }

  template {
    container {
      name    = "database-bootstrap"
      image   = "mcr.microsoft.com/azuredocs/containerapps-helloworld:latest"
      cpu     = 0.5
      memory  = "1Gi"
      command = ["node", "scripts/bootstrap-azure-db.js"]

      env {
        name  = "CLOUD_PROVIDER"
        value = "azure"
      }
      env {
        name  = "DB_AUTH_MODE"
        value = "password"
      }
      env {
        name  = "DB_HOST"
        value = azurerm_postgresql_flexible_server.main.fqdn
      }
      env {
        name  = "DB_PORT"
        value = "5432"
      }
      env {
        name  = "DB_NAME"
        value = var.database_name
      }
      env {
        name  = "DB_ADMIN_USER"
        value = var.db_admin_username
      }
      env {
        name        = "DB_ADMIN_PASSWORD"
        secret_name = "database-admin-password"
      }
      env {
        name  = "DB_USER"
        value = "app_user"
      }
      env {
        name        = "DB_PASSWORD"
        secret_name = "database-app-password"
      }
      env {
        name  = "DB_SSL_MODE"
        value = "require"
      }
      env {
        name  = "RUN_DB_SEED"
        value = "true"
      }
      env {
        name        = "SEED_ADMIN_PASSWORD"
        secret_name = "seed-admin-password"
      }
      env {
        name        = "SEED_SHOPPER_PASSWORD"
        secret_name = "seed-shopper-password"
      }
    }
  }

  depends_on = [
    azurerm_role_assignment.database_job_acr_pull,
    azurerm_role_assignment.database_job_admin_secret,
    azurerm_role_assignment.database_job_app_secret,
    azurerm_role_assignment.database_job_seed_admin_secret,
    azurerm_role_assignment.database_job_seed_shopper_secret,
    azurerm_postgresql_flexible_server_database.main,
    azurerm_postgresql_flexible_server_configuration.require_tls,
    azurerm_private_dns_zone_virtual_network_link.key_vault,
  ]
}

resource "azurerm_cdn_frontdoor_profile" "main" {
  name                = "afd-${var.name_prefix}-${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.main.name
  sku_name            = "Premium_AzureFrontDoor"
}

resource "azurerm_cdn_frontdoor_endpoint" "website" {
  name                     = "web-${var.name_prefix}-${random_string.suffix.result}"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id
  enabled                  = true
}

resource "azurerm_cdn_frontdoor_endpoint" "storage" {
  name                     = "blob-${var.name_prefix}-${random_string.suffix.result}"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id
  enabled                  = true
}

resource "azurerm_cdn_frontdoor_origin_group" "frontend" {
  name                     = "frontend-origin-group"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id

  load_balancing {
    sample_size                        = 4
    successful_samples_required        = 3
    additional_latency_in_milliseconds = 50
  }

  health_probe {
    protocol            = "Https"
    path                = "/health/live"
    request_type        = "GET"
    interval_in_seconds = 100
  }
}

resource "azurerm_cdn_frontdoor_origin" "frontend" {
  name                           = "frontend-private-origin"
  cdn_frontdoor_origin_group_id  = azurerm_cdn_frontdoor_origin_group.frontend.id
  enabled                        = true
  host_name                      = azurerm_container_app.frontend.latest_revision_fqdn
  origin_host_header             = azurerm_container_app.frontend.latest_revision_fqdn
  http_port                      = 80
  https_port                     = 443
  certificate_name_check_enabled = true
  priority                       = 1
  weight                         = 1000

  private_link {
    request_message        = "Approve private Azure Front Door access to the storefront."
    location               = var.location
    private_link_target_id = azurerm_container_app_environment.main.id
    target_type            = "managedEnvironments"
  }
}

resource "azurerm_cdn_frontdoor_origin_group" "storage" {
  name                     = "storage-origin-group"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id

  load_balancing {
    sample_size                        = 4
    successful_samples_required        = 3
    additional_latency_in_milliseconds = 50
  }
}

resource "azurerm_cdn_frontdoor_origin" "storage" {
  name                           = "blob-private-origin"
  cdn_frontdoor_origin_group_id  = azurerm_cdn_frontdoor_origin_group.storage.id
  enabled                        = true
  host_name                      = "${azurerm_storage_account.assets.name}.blob.core.windows.net"
  origin_host_header             = "${azurerm_storage_account.assets.name}.blob.core.windows.net"
  http_port                      = 80
  https_port                     = 443
  certificate_name_check_enabled = true
  priority                       = 1
  weight                         = 1000

  private_link {
    request_message        = "Approve private Azure Front Door access to private receipt blobs."
    location               = var.location
    private_link_target_id = azurerm_storage_account.assets.id
    target_type            = "blob"
  }
}

resource "azurerm_cdn_frontdoor_route" "website" {
  name                          = "website-route"
  cdn_frontdoor_endpoint_id     = azurerm_cdn_frontdoor_endpoint.website.id
  cdn_frontdoor_origin_group_id = azurerm_cdn_frontdoor_origin_group.frontend.id
  cdn_frontdoor_origin_ids      = [azurerm_cdn_frontdoor_origin.frontend.id]
  enabled                       = true
  forwarding_protocol           = "HttpsOnly"
  https_redirect_enabled        = true
  patterns_to_match             = ["/*"]
  supported_protocols           = ["Http", "Https"]
  link_to_default_domain        = true
}

resource "azurerm_cdn_frontdoor_route" "storage" {
  name                          = "storage-route"
  cdn_frontdoor_endpoint_id     = azurerm_cdn_frontdoor_endpoint.storage.id
  cdn_frontdoor_origin_group_id = azurerm_cdn_frontdoor_origin_group.storage.id
  cdn_frontdoor_origin_ids      = [azurerm_cdn_frontdoor_origin.storage.id]
  enabled                       = true
  forwarding_protocol           = "HttpsOnly"
  https_redirect_enabled        = true
  patterns_to_match             = ["/*"]
  supported_protocols           = ["Http", "Https"]
  link_to_default_domain        = true
}

resource "azurerm_cdn_frontdoor_firewall_policy" "main" {
  name                = "waf${var.name_prefix}${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.main.name
  sku_name            = azurerm_cdn_frontdoor_profile.main.sku_name
  enabled             = true
  mode                = "Prevention"
  redirect_url        = "https://${azurerm_cdn_frontdoor_endpoint.website.host_name}/"

  managed_rule {
    type    = "DefaultRuleSet"
    version = "2.1"
    action  = "Block"
  }
}

resource "azurerm_cdn_frontdoor_security_policy" "website" {
  name                     = "website-waf-policy"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id

  security_policies {
    firewall {
      cdn_frontdoor_firewall_policy_id = azurerm_cdn_frontdoor_firewall_policy.main.id
      association {
        domain {
          cdn_frontdoor_domain_id = azurerm_cdn_frontdoor_endpoint.website.id
        }
        patterns_to_match = ["/*"]
      }
    }
  }
}

resource "azurerm_cdn_frontdoor_security_policy" "storage" {
  name                     = "storage-waf-policy"
  cdn_frontdoor_profile_id = azurerm_cdn_frontdoor_profile.main.id

  security_policies {
    firewall {
      cdn_frontdoor_firewall_policy_id = azurerm_cdn_frontdoor_firewall_policy.main.id
      association {
        domain {
          cdn_frontdoor_domain_id = azurerm_cdn_frontdoor_endpoint.storage.id
        }
        patterns_to_match = ["/*"]
      }
    }
  }
}
