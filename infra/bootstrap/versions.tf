terraform {
  required_version = ">= 1.5.7, < 2.0.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  # Bootstrap once with local state, then migrate to this private bucket.
  backend "gcs" {}
}

provider "google" {
  project = var.project_id
  region  = var.region
}
