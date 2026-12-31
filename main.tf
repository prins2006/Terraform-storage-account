
resource "azurerm_resource_group" "rg" {
  name     = "rg-terraform-state"
  location = "Australia East"
}

resource "azurerm_storage_account" "storage" {
  name                     = "mystorageaccount123"
  resource_group_name      = azurerm_resource_group.rg.name
  location                 = azurerm_resource_group.rg.location
  account_tier             = "Standard"
  account_replication_type = "LRS"
  account_kind             = "StorageV2"
}

resource "azurerm_storage_container" "container" {
  name                  = "mycontainer"
  storage_account_id    = azurerm_storage_account.storage.id
  container_access_type = "private"
}
