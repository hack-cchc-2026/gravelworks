terraform {
  required_version = ">= 1.5.7, < 2.0.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  backend "gcs" { prefix = "gravelworks/billing" }
}
provider "google" {
  project               = var.dev_project_id
  region                = var.region
  billing_project       = var.dev_project_id
  user_project_override = true
}
