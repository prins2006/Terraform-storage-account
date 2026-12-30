terraform {
  required_version = ">= 1.6.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "azurerm" {
  features {}
}

data "azurerm_client_config" "current" {}

resource "random_id" "suffix" {
  byte_length = 4
}

locals {
  resource_prefix = "${var.name_prefix}-${random_id.suffix.hex}"
  acr_name        = replace("${var.name_prefix}${random_id.suffix.hex}", "-", "")
  key_vault_name  = "${local.resource_prefix}-kv"
  common_tags = {
    application = "anivault"
    managed_by  = "terraform"
  }
}

resource "azurerm_resource_group" "app" {
  name     = "${local.resource_prefix}-rg"
  location = var.location
  tags     = local.common_tags
}

resource "azurerm_virtual_network" "app" {
  name                = "${local.resource_prefix}-vnet"
  location            = azurerm_resource_group.app.location
  resource_group_name = azurerm_resource_group.app.name
  address_space       = ["10.40.0.0/16"]
  tags                = local.common_tags
}

resource "azurerm_subnet" "container_apps" {
  name                 = "container-apps"
  resource_group_name  = azurerm_resource_group.app.name
  virtual_network_name = azurerm_virtual_network.app.name
  address_prefixes     = ["10.40.0.0/23"]

  delegation {
    name = "container-apps"
    service_delegation {
      name = "Microsoft.App/environments"
      actions = [
        "Microsoft.Network/virtualNetworks/subnets/join/action",
      ]
    }
  }
}

resource "azurerm_subnet" "postgres" {
  name                 = "postgres-flexible-server"
  resource_group_name  = azurerm_resource_group.app.name
  virtual_network_name = azurerm_virtual_network.app.name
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
  name                 = "private-endpoints"
  resource_group_name  = azurerm_resource_group.app.name
  virtual_network_name = azurerm_virtual_network.app.name
  address_prefixes     = ["10.40.3.0/27"]
}

resource "azurerm_private_dns_zone" "postgres" {
  name                = "${local.resource_prefix}.postgres.database.azure.com"
  resource_group_name = azurerm_resource_group.app.name
  tags                = local.common_tags
}

resource "azurerm_private_dns_zone_virtual_network_link" "postgres" {
  name                  = "${local.resource_prefix}-postgres-dns-link"
  resource_group_name   = azurerm_resource_group.app.name
  private_dns_zone_name = azurerm_private_dns_zone.postgres.name
  virtual_network_id    = azurerm_virtual_network.app.id
  registration_enabled  = false
  tags                  = local.common_tags
}

resource "azurerm_private_dns_zone" "key_vault" {
  name                = "privatelink.vaultcore.azure.net"
  resource_group_name = azurerm_resource_group.app.name
  tags                = local.common_tags
}

resource "azurerm_private_dns_zone_virtual_network_link" "key_vault" {
  name                  = "${local.resource_prefix}-key-vault-dns-link"
  resource_group_name   = azurerm_resource_group.app.name
  private_dns_zone_name = azurerm_private_dns_zone.key_vault.name
  virtual_network_id    = azurerm_virtual_network.app.id
  registration_enabled  = false
  tags                  = local.common_tags
}

resource "azurerm_postgresql_flexible_server" "app" {
  name                          = "${local.resource_prefix}-pg"
  resource_group_name           = azurerm_resource_group.app.name
  location                      = azurerm_resource_group.app.location
  version                       = "16"
  delegated_subnet_id           = azurerm_subnet.postgres.id
  private_dns_zone_id           = azurerm_private_dns_zone.postgres.id
  public_network_access_enabled = false
  administrator_login           = "anivaultadmin"
  administrator_password        = random_password.database.result
  sku_name                      = var.postgres_sku_name
  storage_mb                    = 32768
  backup_retention_days         = 7
  geo_redundant_backup_enabled  = false
  tags                          = local.common_tags

  depends_on = [azurerm_private_dns_zone_virtual_network_link.postgres]
}

resource "azurerm_postgresql_flexible_server_database" "app" {
  name      = "anivault"
  server_id = azurerm_postgresql_flexible_server.app.id
  collation = "en_US.utf8"
  charset   = "UTF8"
}

resource "azurerm_container_app_environment" "app" {
  name                           = "${local.resource_prefix}-cae"
  location                       = azurerm_resource_group.app.location
  resource_group_name            = azurerm_resource_group.app.name
  infrastructure_subnet_id       = azurerm_subnet.container_apps.id
  internal_load_balancer_enabled = false
  zone_redundancy_enabled        = false
  tags                           = local.common_tags
}

resource "azurerm_container_registry" "app" {
  name                = local.acr_name
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
  sku                 = "Basic"
  admin_enabled       = false
  tags                = local.common_tags
}

resource "azurerm_user_assigned_identity" "apps" {
  name                = "${local.resource_prefix}-apps-id"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
  tags                = local.common_tags
}

resource "azurerm_role_assignment" "acr_pull" {
  scope                = azurerm_container_registry.app.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.apps.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_key_vault" "app" {
  name                          = local.key_vault_name
  location                      = azurerm_resource_group.app.location
  resource_group_name           = azurerm_resource_group.app.name
  tenant_id                     = data.azurerm_client_config.current.tenant_id
  sku_name                      = "standard"
  rbac_authorization_enabled    = true
  public_network_access_enabled = var.key_vault_public_access_enabled
  soft_delete_retention_days    = 7
  purge_protection_enabled      = true
  tags                          = local.common_tags
}

resource "azurerm_private_endpoint" "key_vault" {
  name                = "${local.resource_prefix}-key-vault-pe"
  location            = azurerm_resource_group.app.location
  resource_group_name = azurerm_resource_group.app.name
  subnet_id           = azurerm_subnet.private_endpoints.id
  tags                = local.common_tags

  private_service_connection {
    name                           = "${local.resource_prefix}-key-vault-psc"
    private_connection_resource_id = azurerm_key_vault.app.id
    subresource_names              = ["vault"]
    is_manual_connection           = false
  }

  private_dns_zone_group {
    name                 = "key-vault"
    private_dns_zone_ids = [azurerm_private_dns_zone.key_vault.id]
  }
}

resource "azurerm_role_assignment" "key_vault_read" {
  scope                = azurerm_key_vault.app.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.apps.principal_id
  principal_type       = "ServicePrincipal"
}

resource "random_password" "database" {
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}<>:?"
}

resource "random_password" "jwt" {
  length  = 48
  special = false
}

resource "random_password" "admin" {
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}<>:?"
}

resource "random_password" "internal_api" {
  length  = 48
  special = false
}

resource "azurerm_key_vault_secret" "database_password" {
  name         = "database-password"
  value        = random_password.database.result
  key_vault_id = azurerm_key_vault.app.id
}

resource "azurerm_key_vault_secret" "jwt_secret" {
  name         = "jwt-secret-key"
  value        = random_password.jwt.result
  key_vault_id = azurerm_key_vault.app.id
}

resource "azurerm_key_vault_secret" "admin_password" {
  name         = "admin-password"
  value        = random_password.admin.result
  key_vault_id = azurerm_key_vault.app.id
}

resource "azurerm_key_vault_secret" "internal_api_key" {
  name         = "internal-api-key"
  value        = random_password.internal_api.result
  key_vault_id = azurerm_key_vault.app.id
}

resource "azurerm_container_app" "internal" {
  count                        = var.deploy_apps ? 1 : 0
  name                         = "internal-service"
  resource_group_name          = azurerm_resource_group.app.name
  container_app_environment_id = azurerm_container_app_environment.app.id
  revision_mode                = "Single"
  tags                         = local.common_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  registry {
    server   = azurerm_container_registry.app.login_server
    identity = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "db-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_password.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "internal-api-key"
    key_vault_secret_id = azurerm_key_vault_secret.internal_api_key.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  template {
    min_replicas = 1
    max_replicas = 2

    container {
      name    = "internal-service"
      image   = "${azurerm_container_registry.app.login_server}/anivault-backend:${var.image_tag}"
      cpu     = 0.25
      memory  = "0.5Gi"
      command = ["uvicorn", "app.internal_main:app", "--host", "0.0.0.0", "--port", "8001"]

      env {
        name  = "ENVIRONMENT"
        value = "production"
      }
      env {
        name  = "DB_HOST"
        value = azurerm_postgresql_flexible_server.app.fqdn
      }
      env {
        name  = "DB_PORT"
        value = "5432"
      }
      env {
        name  = "DB_NAME"
        value = azurerm_postgresql_flexible_server_database.app.name
      }
      env {
        name  = "DB_USER"
        value = azurerm_postgresql_flexible_server.app.administrator_login
      }
      env {
        name        = "DB_PASSWORD"
        secret_name = "db-password"
      }
      env {
        name  = "DB_SSLMODE"
        value = "require"
      }
      env {
        name        = "INTERNAL_SERVICE_API_KEY"
        secret_name = "internal-api-key"
      }

      liveness_probe {
        transport        = "HTTP"
        port             = 8001
        path             = "/health"
        initial_delay    = 15
        interval_seconds = 30
      }
    }
  }

  ingress {
    external_enabled = false
    target_port      = 8001
    transport        = "http"
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_role_assignment.acr_pull,
    azurerm_role_assignment.key_vault_read,
    azurerm_key_vault_secret.database_password,
    azurerm_key_vault_secret.internal_api_key,
  ]
}

resource "azurerm_container_app" "backend" {
  count                        = var.deploy_apps ? 1 : 0
  name                         = "backend"
  resource_group_name          = azurerm_resource_group.app.name
  container_app_environment_id = azurerm_container_app_environment.app.id
  revision_mode                = "Single"
  tags                         = local.common_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  registry {
    server   = azurerm_container_registry.app.login_server
    identity = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "db-password"
    key_vault_secret_id = azurerm_key_vault_secret.database_password.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "jwt-secret-key"
    key_vault_secret_id = azurerm_key_vault_secret.jwt_secret.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "admin-password"
    key_vault_secret_id = azurerm_key_vault_secret.admin_password.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  secret {
    name                = "internal-api-key"
    key_vault_secret_id = azurerm_key_vault_secret.internal_api_key.id
    identity            = azurerm_user_assigned_identity.apps.id
  }

  template {
    min_replicas = 1
    max_replicas = 3

    container {
      name   = "backend"
      image  = "${azurerm_container_registry.app.login_server}/anivault-backend:${var.image_tag}"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "ENVIRONMENT"
        value = "production"
      }
      env {
        name  = "DB_HOST"
        value = azurerm_postgresql_flexible_server.app.fqdn
      }
      env {
        name  = "DB_PORT"
        value = "5432"
      }
      env {
        name  = "DB_NAME"
        value = azurerm_postgresql_flexible_server_database.app.name
      }
      env {
        name  = "DB_USER"
        value = azurerm_postgresql_flexible_server.app.administrator_login
      }
      env {
        name        = "DB_PASSWORD"
        secret_name = "db-password"
      }
      env {
        name  = "DB_SSLMODE"
        value = "require"
      }
      env {
        name        = "JWT_SECRET_KEY"
        secret_name = "jwt-secret-key"
      }
      env {
        name  = "JWT_EXPIRE_MINUTES"
        value = "60"
      }
      env {
        name  = "ADMIN_EMAIL"
        value = var.admin_email
      }
      env {
        name        = "ADMIN_PASSWORD"
        secret_name = "admin-password"
      }
      env {
        name  = "ADMIN_NAME"
        value = "AniVault Admin"
      }
      env {
        name  = "CORS_ORIGINS"
        value = ""
      }
      env {
        name  = "INTERNAL_SERVICE_USE"
        value = "true"
      }
      env {
        name  = "INTERNAL_SERVICE_URL"
        value = "http://${azurerm_container_app.internal[0].ingress[0].fqdn}"
      }
      env {
        name        = "INTERNAL_SERVICE_API_KEY"
        secret_name = "internal-api-key"
      }
      env {
        name  = "SEED_SAMPLE_DATA"
        value = "false"
      }

      liveness_probe {
        transport        = "HTTP"
        port             = 8000
        path             = "/health"
        initial_delay    = 15
        interval_seconds = 30
      }
    }
  }

  ingress {
    external_enabled = false
    target_port      = 8000
    transport        = "http"
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_container_app.internal,
    azurerm_role_assignment.acr_pull,
    azurerm_role_assignment.key_vault_read,
    azurerm_key_vault_secret.database_password,
    azurerm_key_vault_secret.jwt_secret,
    azurerm_key_vault_secret.admin_password,
    azurerm_key_vault_secret.internal_api_key,
    azurerm_postgresql_flexible_server_database.app,
  ]
}

resource "azurerm_container_app" "frontend" {
  count                        = var.deploy_apps ? 1 : 0
  name                         = "frontend"
  resource_group_name          = azurerm_resource_group.app.name
  container_app_environment_id = azurerm_container_app_environment.app.id
  revision_mode                = "Single"
  tags                         = local.common_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  registry {
    server   = azurerm_container_registry.app.login_server
    identity = azurerm_user_assigned_identity.apps.id
  }

  template {
    min_replicas = 1
    max_replicas = 3

    container {
      name   = "frontend"
      image  = "${azurerm_container_registry.app.login_server}/anivault-frontend:${var.image_tag}"
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "BACKEND_URL"
        value = "http://${azurerm_container_app.backend[0].ingress[0].fqdn}"
      }

      liveness_probe {
        transport        = "HTTP"
        port             = 80
        path             = "/health"
        initial_delay    = 10
        interval_seconds = 30
      }
    }
  }

  ingress {
    external_enabled           = true
    target_port                = 80
    transport                  = "http"
    allow_insecure_connections = false
    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  depends_on = [
    azurerm_role_assignment.acr_pull,
    azurerm_container_app.backend,
  ]
}
