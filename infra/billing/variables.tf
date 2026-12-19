variable "dev_project_id" { type = string }
variable "region" { type = string }
variable "billing_account_id" {
  type      = string
  sensitive = true
}
variable "dev_project_number" { type = string }
variable "prod_project_number" { type = string }
variable "alert_amount_clp" {
  type        = number
  description = "The guard also requires the same fixed alert amount and uses five times this value as its cutoff."
  default     = 20254
  validation {
    condition     = var.alert_amount_clp == 20254
    error_message = "Update the separately managed billing guard before changing this amount."
  }
}
