# Real takeoff API, built and deployed from maramir6/gravelworks-takeoff (see docs/takeoff-deploy.md).
#
# - Separate Cloud Run service, private: only the gravelworks-run identity (the same-origin
#   proxy of the main service) may invoke it. The browser never sees it directly.
# - Separate GitHub trust: its own OIDC provider in the existing pool, restricted to the takeoff
#   repository, branch, workflow and event, and its own deployer that can only push to its own
#   Artifact Registry repository and update this one service. It cannot touch the main service,
#   IAM, Terraform state or secrets values.
# - Everything is gated by enable_takeoff (default false): with it off, the plan is unchanged.

locals {
  takeoff_sample_image = "us-docker.pkg.dev/cloudrun/container/hello"
  # GW_BACKEND_URL for the main service: this service when enabled, otherwise the manual value.
  takeoff_backend_url = var.enable_takeoff ? google_cloud_run_v2_service.takeoff[0].uri : var.takeoff_backend_url
}

resource "google_service_account" "takeoff_runtime" {
  count        = var.enable_takeoff ? 1 : 0
  account_id   = "gw-takeoff-run"
  display_name = "GravelWorks takeoff API runtime"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "takeoff_deployer" {
  count        = var.enable_takeoff ? 1 : 0
  account_id   = "gw-takeoff-deploy"
  display_name = "GravelWorks takeoff API deployer (GitHub maramir6/gravelworks-takeoff)"
  depends_on   = [google_project_service.api]
}

resource "google_artifact_registry_repository" "takeoff" {
  count         = var.enable_takeoff ? 1 : 0
  location      = var.region
  repository_id = "gravelworks-takeoff"
  format        = "DOCKER"
  depends_on    = [google_project_service.api]
}

resource "google_artifact_registry_repository_iam_member" "takeoff_deployer_writer" {
  count      = var.enable_takeoff ? 1 : 0
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.takeoff[0].repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.takeoff_deployer[0].email}"
}

# --- runtime permissions: the same data plane the real API needs ---------------------------

resource "google_storage_bucket_iam_member" "takeoff_runtime" {
  count  = var.enable_takeoff ? 1 : 0
  bucket = google_storage_bucket.files.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

# Signed upload URLs are signed through IAM with the attached account: scoped to itself.
resource "google_service_account_iam_member" "takeoff_runtime_signing" {
  count              = var.enable_takeoff ? 1 : 0
  service_account_id = google_service_account.takeoff_runtime[0].name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

resource "google_project_iam_member" "takeoff_cloud_sql_client" {
  count   = var.enable_takeoff && var.enable_database ? 1 : 0
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

resource "google_secret_manager_secret_iam_member" "takeoff_database_url" {
  count     = var.enable_takeoff && var.enable_database ? 1 : 0
  secret_id = google_secret_manager_secret.database_url.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

resource "google_secret_manager_secret_iam_member" "takeoff_anthropic" {
  count     = var.enable_takeoff && var.enable_assistant ? 1 : 0
  secret_id = google_secret_manager_secret.anthropic.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

resource "google_secret_manager_secret_iam_member" "takeoff_openai" {
  count     = var.enable_takeoff && var.enable_openai ? 1 : 0
  secret_id = google_secret_manager_secret.openai.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.takeoff_runtime[0].email}"
}

# --- GitHub trust for the takeoff repository ------------------------------------------------

resource "google_iam_workload_identity_pool_provider" "takeoff" {
  count                              = var.enable_takeoff ? 1 : 0
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "takeoff"
  display_name                       = "Takeoff API deployment workflow"
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.owner_id"      = "assertion.repository_owner_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.workflow_ref"  = "assertion.workflow_ref"
    "attribute.event_name"    = "assertion.event_name"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_id == '${var.takeoff_github_repository_id}'",
    "assertion.repository_owner_id == '${var.takeoff_github_owner_id}'",
    "assertion.ref == 'refs/heads/${var.deployment_branch}'",
    "assertion.workflow_ref == '${var.takeoff_github_workflow_ref}'",
    "assertion.event_name in ['push', 'workflow_dispatch']",
  ])
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
  lifecycle {
    precondition {
      condition = (
        can(regex("^[0-9]+$", var.takeoff_github_repository_id)) &&
        can(regex("^[0-9]+$", var.takeoff_github_owner_id)) &&
        var.takeoff_github_repository_id != var.github_repository_id &&
        endswith(var.takeoff_github_workflow_ref, "/.github/workflows/deploy-gcp.yml@refs/heads/${var.deployment_branch}")
      )
      error_message = "The takeoff trust needs numeric repository/owner IDs of a different repository and its deploy-gcp.yml workflow on the deployment branch."
    }
  }
}

# The principal set is pool-wide, but only the takeoff provider accepts this repository ID,
# and the main provider only accepts the gravelworks repository ID: the two deployers stay apart.
resource "google_service_account_iam_member" "takeoff_github_deployer" {
  count              = var.enable_takeoff ? 1 : 0
  service_account_id = google_service_account.takeoff_deployer[0].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.takeoff_github_repository_id}"
  depends_on         = [google_iam_workload_identity_pool_provider.takeoff]
}

resource "google_service_account_iam_member" "takeoff_deployer_runtime_user" {
  count              = var.enable_takeoff ? 1 : 0
  service_account_id = google_service_account.takeoff_runtime[0].name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.takeoff_deployer[0].email}"
}

# --- the service -----------------------------------------------------------------------------

resource "google_cloud_run_v2_service" "takeoff" {
  count               = var.enable_takeoff ? 1 : 0
  name                = "gravelworks-takeoff-api"
  location            = var.region
  deletion_protection = true
  # Reached by the main service through its run.app URL with an ID token; no public invoker.
  ingress = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.takeoff_runtime[0].email
    max_instance_request_concurrency = 10
    timeout                          = "900s"
    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }
    dynamic "volumes" {
      for_each = var.enable_database ? [1] : []
      content {
        name = "cloudsql"
        cloud_sql_instance { instances = [google_sql_database_instance.postgres[0].connection_name] }
      }
    }
    containers {
      image = var.takeoff_image
      ports { container_port = 8080 }
      resources {
        limits            = { cpu = "2", memory = "4Gi" }
        cpu_idle          = false
        startup_cpu_boost = true
      }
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
        # API only: the frontend is served by the main service.
        name  = "SERVE_FRONTEND"
        value = "0"
      }
      dynamic "env" {
        for_each = var.takeoff_assistant_backend == "openai" ? [1] : []
        content {
          name  = "GW_ASSISTANT_BACKEND"
          value = "openai"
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
    # The takeoff workflow updates only the image; everything else is owned here.
    ignore_changes = [template[0].containers[0].image, client, client_version]
    precondition {
      condition     = var.takeoff_image == local.takeoff_sample_image || startswith(var.takeoff_image, "${var.region}-docker.pkg.dev/${var.project_id}/gravelworks-takeoff/")
      error_message = "takeoff_image must be the Cloud Run sample (first apply) or an image in this project's gravelworks-takeoff repository."
    }
    precondition {
      condition     = var.takeoff_assistant_backend != "openai" || var.enable_openai
      error_message = "takeoff_assistant_backend = openai needs enable_openai."
    }
  }

  depends_on = [
    google_secret_manager_secret_iam_member.takeoff_database_url,
    google_secret_manager_secret_iam_member.takeoff_anthropic,
    google_secret_manager_secret_iam_member.takeoff_openai,
    google_project_iam_member.takeoff_cloud_sql_client,
  ]
}

# Only the main service's runtime identity (its /api proxy) may call the API.
resource "google_cloud_run_v2_service_iam_member" "takeoff_proxy_invoker" {
  count    = var.enable_takeoff ? 1 : 0
  name     = google_cloud_run_v2_service.takeoff[0].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.runtime.email}"
}

# The takeoff deployer can roll out new revisions of this one service, and nothing else.
resource "google_cloud_run_v2_service_iam_member" "takeoff_deployer" {
  count    = var.enable_takeoff ? 1 : 0
  name     = google_cloud_run_v2_service.takeoff[0].name
  location = var.region
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.takeoff_deployer[0].email}"
}
