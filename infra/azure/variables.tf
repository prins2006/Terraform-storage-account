variable "location" {
  description = "Azure region for the regional application and data plane."
  type        = string
  default     = "centralindia"
}

variable "name_prefix" {
  description = "Short lowercase prefix used to name Azure resources."
  type        = string
  default     = "kansosupply"

  validation {
    condition     = can(regex("^[a-z0-9]{3,15}$", var.name_prefix))
    error_message = "name_prefix must contain 3-15 lowercase letters or numbers."
  }
}

variable "terraform_operator_ip" {
  description = "The Terraform operator's public IPv4 CIDR, normally a single /32. Key Vault denies all other public data-plane traffic."
  type        = string

  validation {
    condition     = can(cidrhost(var.terraform_operator_ip, 0)) && can(regex("^[0-9.]+/[0-9]+$", var.terraform_operator_ip))
    error_message = "terraform_operator_ip must be an IPv4 CIDR such as 203.0.113.10/32."
  }
}

variable "github_repository" {
  description = "GitHub repository allowed to publish application images, in owner/repository format."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must use owner/repository format."
  }
}

variable "github_branch" {
  description = "Branch whose GitHub Actions workflow can publish images to Azure Container Registry."
  type        = string
  default     = "main"
}

variable "db_admin_username" {
  description = "Initial PostgreSQL administrator login. Its generated password is stored in Key Vault."
  type        = string
  default     = "kanso_admin"

  validation {
    condition     = can(regex("^[A-Za-z][A-Za-z0-9_]{2,62}$", var.db_admin_username))
    error_message = "db_admin_username must be 3-63 letters, numbers, or underscores and start with a letter."
  }
}

variable "database_name" {
  description = "Application PostgreSQL database name."
  type        = string
  default     = "cloudvault"
}

variable "cors_origin" {
  description = "Allowed cross-origin browser origin. The site uses same-origin API calls by default."
  type        = string
  default     = "https://localhost"
}
