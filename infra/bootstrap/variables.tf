variable "project_id" { type = string }
variable "region" { type = string }
variable "state_bucket_name" { type = string }
variable "github_repository_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "Use the immutable numeric repository ID."
  }
}
variable "github_owner_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]+$", var.github_owner_id))
    error_message = "Use the immutable numeric owner ID."
  }
}
variable "github_repository" {
  type = string
  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "Use owner/repository without shell or CEL metacharacters."
  }
}
variable "deployment_branch" {
  type = string
  validation {
    condition     = contains(["dev", "main"], var.deployment_branch)
    error_message = "Use dev or main."
  }
}
variable "enable_ci_bindings" {
  type        = bool
  description = "Grant the Terraform CI identity access only after the workflows are reviewed."
  default     = false
}
variable "billing_account_id" {
  type        = string
  description = "Optional billing account ID; set only for the development billing guard."
  default     = ""
  validation {
    condition     = var.billing_account_id == "" || can(regex("^[A-F0-9]{6}-[A-F0-9]{6}-[A-F0-9]{6}$", var.billing_account_id))
    error_message = "Use a valid billing account ID."
  }
}
variable "manage_billing_budget" {
  type        = bool
  description = "Allow the development Terraform identity to manage billing budgets."
  default     = false
}
