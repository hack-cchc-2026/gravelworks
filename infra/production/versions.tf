terraform {
  required_version = ">= 1.5.7, < 2.0.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 7.0"
    }
  }
  # Supply -backend-config=bucket=... during init. Never commit state or plans.
  backend "gcs" {
    prefix = "gravelworks/prod"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}
