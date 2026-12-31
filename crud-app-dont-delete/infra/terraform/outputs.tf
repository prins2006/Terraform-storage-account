output "frontend_url" {
  description = "Public HTTPS URL for the frontend (available when deploy_apps=true)."
  value       = var.deploy_apps ? "https://${azurerm_container_app.frontend[0].ingress[0].fqdn}" : null
}

output "container_registry" {
  description = "ACR login server."
  value       = azurerm_container_registry.app.login_server
}

output "container_registry_name" {
  description = "ACR resource name, used by the Azure CLI login command."
  value       = azurerm_container_registry.app.name
}

output "resource_group_name" {
  description = "Resource group containing the deployment."
  value       = azurerm_resource_group.app.name
}

output "initial_admin_email" {
  description = "Email address for the initial application administrator."
  value       = var.admin_email
}

output "initial_admin_password" {
  description = "Password generated for the initial application administrator."
  value       = random_password.admin.result
  sensitive   = true
}
