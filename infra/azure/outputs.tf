output "website_url" {
  description = "Globally distributed HTTPS application endpoint protected by Azure Front Door Premium WAF."
  value       = "https://${azurerm_cdn_frontdoor_endpoint.website.host_name}"
}

output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "container_registry_name" {
  value = azurerm_container_registry.main.name
}

output "storage_account_name" {
  value = azurerm_storage_account.assets.name
}

output "container_app_environment_name" {
  value = azurerm_container_app_environment.main.name
}

output "container_registry_login_server" {
  value = azurerm_container_registry.main.login_server
}

output "catalog_container_app_name" {
  value = azurerm_container_app.catalog.name
}

output "orders_container_app_name" {
  value = azurerm_container_app.orders.name
}

output "frontend_container_app_name" {
  value = azurerm_container_app.frontend.name
}

output "database_bootstrap_job_name" {
  value = azurerm_container_app_job.database_bootstrap.name
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}

output "github_actions_client_id" {
  description = "Set this non-secret value as the AZURE_CLIENT_ID repository variable."
  value       = azurerm_user_assigned_identity.github_actions.client_id
}

output "azure_tenant_id" {
  value = data.azurerm_client_config.current.tenant_id
}

output "azure_subscription_id" {
  value = data.azurerm_client_config.current.subscription_id
}

output "private_endpoint_approval_required" {
  description = "Azure Front Door Premium private origin requests must be approved before traffic will reach the app or storage."
  value       = "Approve the pending private endpoint connections on the Container Apps environment and Storage account."
}
