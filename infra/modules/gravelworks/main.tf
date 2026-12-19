data "google_project" "current" {}

locals {
  apis = toset([
    "artifactregistry.googleapis.com", "cloudresourcemanager.googleapis.com",
    "iam.googleapis.com", "iamcredentials.googleapis.com", "iap.googleapis.com",
    "run.googleapis.com", "secretmanager.googleapis.com", "serviceusage.googleapis.com",
    "sqladmin.googleapis.com", "sts.googleapis.com", "storage.googleapis.com",
  ])
}

resource "google_project_service" "api" {
  for_each           = local.apis
  service            = each.value
  disable_on_destroy = false
}

resource "google_service_account" "runtime" {
  account_id   = "gravelworks-run"
  display_name = "GravelWorks Cloud Run runtime"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "deployer" {
  account_id   = "gravelworks-deploy"
  display_name = "GravelWorks GitHub application deployer"
  depends_on   = [google_project_service.api]
}

resource "google_artifact_registry_repository" "app" {
  location      = var.region
  repository_id = "gravelworks"
  format        = "DOCKER"
  depends_on    = [google_project_service.api]
}

# The application deployer can publish only to this repository, not administer IAM.
resource "google_artifact_registry_repository_iam_member" "deployer_writer" {
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.app.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deployer.email}"
}

# The deployer reads project IAM to fail closed on inherited public grants.
resource "google_project_iam_member" "deployer_browser" {
  project = var.project_id
  role    = "roles/browser"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_storage_bucket" "files" {
  name                        = "${var.project_id}-gravelworks-files"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  dynamic "cors" {
    for_each = length(var.browser_origins) == 0 ? [] : [1]
    content {
      origin          = sort(tolist(var.browser_origins))
      method          = ["PUT"]
      response_header = ["Content-Type", "ETag"]
      max_age_seconds = 3600
    }
  }
  depends_on = [google_project_service.api]
}

resource "google_storage_bucket_iam_member" "runtime" {
  count  = var.enable_gcs_uploads ? 1 : 0
  bucket = google_storage_bucket.files.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

# The current private backend signs with its own attached service account via IAM.
# Scope Token Creator to this account, not the project; this is still powerful.
resource "google_service_account_iam_member" "runtime_signing" {
  count              = var.enable_gcs_uploads ? 1 : 0
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_iam_member" "cloud_sql_client" {
  count   = var.enable_database ? 1 : 0
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_sql_database_instance" "postgres" {
  count               = var.enable_database ? 1 : 0
  name                = "gravelworks-postgres"
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = true
  settings {
    # PostgreSQL 16 defaults to Enterprise Plus, which rejects shared-core tiers.
    edition           = "ENTERPRISE"
    tier              = "db-f1-micro"
    availability_type = "ZONAL"
    disk_autoresize   = true
    backup_configuration { enabled = true }
    ip_configuration { ipv4_enabled = true }
  }
  depends_on = [google_project_service.api]
}

resource "google_sql_database" "app" {
  count    = var.enable_database ? 1 : 0
  name     = "gravelworks"
  instance = google_sql_database_instance.postgres[0].name
}

# Only secret metadata is managed here: no secret values in Terraform state.
resource "google_secret_manager_secret" "database_url" {
  secret_id = "gravelworks-database-url"
  replication {
    auto {}
  }
  depends_on = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "database_url" {
  secret_id = google_secret_manager_secret.database_url.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_secret_manager_secret" "anthropic" {
  secret_id = "gravelworks-anthropic-api-key"
  replication {
    auto {}
  }
  depends_on = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "anthropic" {
  secret_id = google_secret_manager_secret.anthropic.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_secret_manager_secret" "openai" {
  secret_id = "gravelworks-openai-api-key"
  replication {
    auto {}
  }
  depends_on = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "openai" {
  count     = var.enable_openai ? 1 : 0
  secret_id = google_secret_manager_secret.openai.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "gravelworks-github"
  display_name              = "GravelWorks GitHub Actions"
  depends_on                = [google_project_service.api]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "Restricted deployment workflow"
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.owner_id"      = "assertion.repository_owner_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.workflow_ref"  = "assertion.workflow_ref"
    "attribute.event_name"    = "assertion.event_name"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_id == '${var.github_repository_id}'",
    "assertion.repository_owner_id == '${var.github_owner_id}'",
    "assertion.ref == 'refs/heads/${var.deployment_branch}'",
    "assertion.workflow_ref == '${var.github_workflow_ref}'",
    "assertion.event_name in ['push', 'workflow_dispatch']",
  ])
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
  lifecycle {
    precondition {
      condition     = var.deployment_branch == "dev" ? endswith(var.github_workflow_ref, "/.github/workflows/deploy.yml@refs/heads/dev") : endswith(var.github_workflow_ref, "/.github/workflows/deploy-prod.yml@refs/heads/main")
      error_message = "The trusted workflow must match the deployment branch and environment."
    }
  }
}

resource "google_service_account_iam_member" "github_deployer" {
  count              = var.enable_federation ? 1 : 0
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.github_repository_id}"
}

resource "google_service_account_iam_member" "deployer_runtime_user" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_project_service_identity" "iap" {
  provider   = google-beta
  project    = var.project_id
  service    = "iap.googleapis.com"
  depends_on = [google_project_service.api]
}

resource "google_cloud_run_v2_service" "app" {
  count               = var.enable_service ? 1 : 0
  name                = "gravelworks"
  location            = var.region
  deletion_protection = true
  iap_enabled         = true
  ingress             = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.runtime.email
    max_instance_request_concurrency = 4
    timeout                          = "300s"
    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }
    dynamic "volumes" {
      for_each = var.enable_database ? [1] : []
      content {
        name = "cloudsql"
        cloud_sql_instance { instances = [google_sql_database_instance.postgres[0].connection_name] }
      }
    }
    containers {
      image = var.image
      ports { container_port = 8080 }
      resources { limits = { cpu = "1", memory = "1Gi" } }
      dynamic "volume_mounts" {
        for_each = var.enable_database ? [1] : []
        content {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }
      }
      env {
        name  = "STORAGE"
        value = "gcs"
      }
      env {
        name  = "GCS_BUCKET"
        value = google_storage_bucket.files.name
      }
      env {
        name  = "SERVE_FRONTEND"
        value = "1"
      }
      dynamic "env" {
        for_each = local.takeoff_backend_url == "" ? [] : [1]
        content {
          name  = "GW_BACKEND_URL"
          value = local.takeoff_backend_url
        }
      }
      dynamic "env" {
        for_each = var.enable_assistant ? [1] : []
        content {
          name = "ANTHROPIC_API_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.anthropic.secret_id
              version = "latest"
            }
          }
        }
      }
      dynamic "env" {
        for_each = var.enable_openai ? [1] : []
        content {
          name = "OPENAI_API_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.openai.secret_id
              version = "latest"
            }
          }
        }
      }
      dynamic "env" {
        for_each = var.enable_database ? [1] : []
        content {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.database_url.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }
  lifecycle {
    # Deployments update only the image via a separately approved workflow.
    ignore_changes = [template[0].containers[0].image]
    precondition {
      condition     = startswith(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/gravelworks/") && length(var.iap_members) > 0
      error_message = "Provide an immutable image in this project's GravelWorks Artifact Registry repository and at least one explicit IAP principal."
    }
  }
  depends_on = [
    google_project_service_identity.iap,
    google_secret_manager_secret_iam_member.database_url,
    google_secret_manager_secret_iam_member.openai,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "iap_invoker" {
  count    = var.enable_service ? 1 : 0
  name     = google_cloud_run_v2_service.app[0].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_project_service_identity.iap.email}"
}

resource "google_cloud_run_v2_service_iam_member" "deployer" {
  count    = var.enable_service ? 1 : 0
  name     = google_cloud_run_v2_service.app[0].name
  location = var.region
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_iap_web_cloud_run_service_iam_member" "authorized" {
  for_each               = var.enable_service ? var.iap_members : toset([])
  project                = var.project_id
  location               = var.region
  cloud_run_service_name = google_cloud_run_v2_service.app[0].name
  role                   = "roles/iap.httpsResourceAccessor"
  member                 = each.value
}
