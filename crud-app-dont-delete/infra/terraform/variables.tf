variable "location" {
  description = "Azure region for the application resources."
  type        = string
  default     = "eastus"
}

variable "name_prefix" {
  description = "Short prefix used to generate unique Azure resource names."
  type        = string
  default     = "anivault"

  validation {
    condition     = can(regex("^[a-zA-Z0-9-]{3,10}$", var.name_prefix))
    error_message = "name_prefix must be 3-10 letters, numbers, or hyphens."
  }
}

variable "postgres_sku_name" {
  description = "Azure Database for PostgreSQL Flexible Server SKU."
  type        = string
  default     = "B_Standard_B1ms"
}

variable "admin_email" {
  description = "Email for the initial application administrator."
  type        = string
  default     = "admin@example.com"
}

variable "deploy_apps" {
  description = "Create the Container Apps after their images have been pushed to ACR."
  type        = bool
  default     = false
}

variable "image_tag" {
  description = "Existing tag for the frontend and backend images in ACR."
  type        = string
  default     = "latest"
}

variable "key_vault_public_access_enabled" {
  description = "Keep the Key Vault public endpoint enabled for Terraform provisioning. Set false when Terraform runs from the VNet or a connected network."
  type        = bool
  default     = true
}
