# The Google OAuth client is created in Google Auth Platform. Its secret is
# configured out of band because the provider otherwise stores it in state.
# IAP returns only a hash, so Terraform manages the client ID but ignores the
# write-only secret. Rotate the secret and update IAP together.
resource "google_iap_settings" "cloud_run_oauth" {
  name            = "projects/${data.google_project.iap_project.number}/iap_web/cloud_run-${var.region}/services/gravelworks"
  deletion_policy = "PREVENT"

  access_settings {
    oauth_settings {
      client_id = var.iap_oauth_client_id
    }
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [access_settings[0].oauth_settings[0].client_secret]
  }
}

data "google_project" "iap_project" {
  project_id = var.project_id
}

variable "iap_oauth_client_id" {
  type        = string
  description = "Google OAuth client ID used by IAP for the development service."
  default     = "537391736599-trk94vkn7omotjgu8434fl0aua84q6pj.apps.googleusercontent.com"
}
