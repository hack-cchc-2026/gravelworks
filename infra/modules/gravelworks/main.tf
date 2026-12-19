data "google_project" "current" {}

locals {
  apis = toset([
    "artifactregistry.googleapis.com", "cloudresourcemanager.googleapis.com",
    "iam.googleapis.com", "iamcredentials.googleapis.com", "iap.googleapis.com",
    "run.googleapis.com", "secretmanager.googleapis.com", "serviceusage.googleapis.com",
    "sqladmin.googleapis.com", "sts.googleapis.com", "storage.googleapis.com",
    "cloudtasks.googleapis.com", "eventarc.googleapis.com", "pubsub.googleapis.com",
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

resource "google_service_account" "takeoff_runtime" {
  account_id   = "takeoff-run"
  display_name = "Takeoff worker runtime"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "takeoff_deployer" {
  account_id   = "gw-takeoff-deploy"
  display_name = "Takeoff GitHub Actions deployer"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "takeoff_task_signer" {
  account_id   = "takeoff-task"
  display_name = "Cloud Tasks OIDC signer for Takeoff worker"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "eventarc" {
  count        = var.enable_takeoff_eventarc ? 1 : 0
  account_id   = "takeoff-events"
  display_name = "Eventarc delivery identity for Takeoff results"
  depends_on   = [google_project_service.api]
}

resource "google_artifact_registry_repository" "takeoff" {
  location      = var.region
  repository_id = "gravelworks-takeoff"
  format        = "DOCKER"
  depends_on    = [google_project_service.api]
}

resource "google_artifact_registry_repository_iam_member" "takeoff_deployer_writer" {
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.takeoff.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.takeoff_deployer.email}"
}

resource "google_service_account_iam_member" "takeoff_deployer_runtime_user" {
  service_account_id = google_service_account.takeoff_runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.takeoff_deployer.email}"
}

resource "google_project_iam_member" "takeoff_deployer_run_developer" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = "serviceAccount:${google_service_account.takeoff_deployer.email}"
  condition {
    title       = "takeoff-service-only"
    description = "Limit the deployer to the Terraform-managed Takeoff Cloud Run service."
    expression  = "resource.name == 'projects/${var.project_id}/locations/${var.region}/services/gravelworks-takeoff'"
  }
}

resource "google_storage_bucket" "takeoff_inputs" {
  name                        = "${var.project_id}-takeoff-inputs"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  depends_on = [google_project_service.api]
}

resource "google_storage_bucket_iam_member" "gravelworks_input_writer" {
  bucket = google_storage_bucket.takeoff_inputs.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_storage_bucket" "takeoff_results" {
  name                        = "${var.project_id}-takeoff-results"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  retention_policy {
    retention_period = 2592000
    is_locked        = false
  }
  depends_on = [google_project_service.api]
}

resource "google_storage_bucket_iam_member" "takeoff_input_reader" {
  bucket = google_storage_bucket.takeoff_inputs.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.takeoff_runtime.email}"
}

resource "google_storage_bucket_iam_member" "takeoff_result_writer" {
  bucket = google_storage_bucket.takeoff_results.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.takeoff_runtime.email}"
}

resource "google_storage_bucket_iam_member" "takeoff_result_reader" {
  bucket = google_storage_bucket.takeoff_results.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.takeoff_runtime.email}"
}

resource "google_storage_bucket_iam_member" "gravelworks_result_reader" {
  bucket = google_storage_bucket.takeoff_results.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_cloud_tasks_queue" "takeoff" {
  name     = "takeoff-generation"
  location = var.region
  rate_limits {
    max_concurrent_dispatches = 5
    max_dispatches_per_second = 1
  }
  retry_config {
    max_attempts       = 10
    max_retry_duration = "86400s"
    min_backoff        = "10s"
    max_backoff        = "3600s"
    max_doublings      = 5
  }
  depends_on = [google_project_service.api]
}

resource "google_cloud_tasks_queue_iam_member" "gravelworks_enqueuer" {
  name     = google_cloud_tasks_queue.takeoff.name
  location = google_cloud_tasks_queue.takeoff.location
  role     = "roles/cloudtasks.enqueuer"
  member   = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_service_account_iam_member" "gravelworks_task_signer" {
  service_account_id = google_service_account.takeoff_task_signer.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_service_identity" "cloud_tasks" {
  provider   = google-beta
  project    = var.project_id
  service    = "cloudtasks.googleapis.com"
  depends_on = [google_project_service.api]
}

resource "google_service_account_iam_member" "cloud_tasks_token_creator" {
  service_account_id = google_service_account.takeoff_task_signer.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_project_service_identity.cloud_tasks.email}"
}

resource "google_iam_workload_identity_pool_provider" "takeoff_github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "takeoff"
  display_name                       = "Takeoff GitHub Actions deploy workflows"
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.owner_id"      = "assertion.repository_owner_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.workflow_ref"  = "assertion.workflow_ref"
    "attribute.environment"   = "assertion.environment"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_id == '${var.takeoff_repository_id}'",
    "assertion.repository_owner_id == '${var.takeoff_owner_id}'",
    "assertion.workflow_ref == (assertion.ref == 'refs/heads/dev' ? '${var.takeoff_development_workflow_ref}' : '${var.takeoff_production_workflow_ref}')",
    "assertion.event_name == 'push'",
    "(assertion.ref == 'refs/heads/dev' && assertion.environment == 'gravelworks-dev') || (assertion.ref == 'refs/heads/main' && assertion.environment == 'gravelworks-prod')",
  ])
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
}

resource "google_service_account_iam_member" "takeoff_github_deployer" {
  count              = var.enable_takeoff_federation ? 1 : 0
  service_account_id = google_service_account.takeoff_deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.takeoff_repository_id}"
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
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_QUEUE"
          value = google_cloud_tasks_queue.takeoff.name
        }
      }
      dynamic "env" {
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_QUEUE_LOCATION"
          value = var.region
        }
      }
      dynamic "env" {
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_WORKER_URL"
          value = google_cloud_run_v2_service.takeoff_worker[0].uri
        }
      }
      dynamic "env" {
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_TASK_SERVICE_ACCOUNT"
          value = google_service_account.takeoff_task_signer.email
        }
      }
      dynamic "env" {
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_INPUT_BUCKET"
          value = google_storage_bucket.takeoff_inputs.name
        }
      }
      dynamic "env" {
        for_each = var.enable_takeoff_worker ? [1] : []
        content {
          name  = "TAKEOFF_RESULT_BUCKET"
          value = google_storage_bucket.takeoff_results.name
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

resource "google_cloud_run_v2_service" "takeoff_worker" {
  count               = var.enable_takeoff_worker ? 1 : 0
  name                = "gravelworks-takeoff"
  location            = var.region
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"

  template {
    service_account                  = google_service_account.takeoff_runtime.email
    max_instance_request_concurrency = 1
    timeout                          = "900s"
    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }
    containers {
      image = var.takeoff_image
      ports { container_port = 8080 }
      resources { limits = { cpu = "2", memory = "2Gi" } }
      env {
        name  = "TAKEOFF_INPUT_BUCKET"
        value = google_storage_bucket.takeoff_inputs.name
      }
      env {
        name  = "TAKEOFF_RESULT_BUCKET"
        value = google_storage_bucket.takeoff_results.name
      }
    }
  }
  lifecycle {
    ignore_changes = [template[0].containers[0].image]
    precondition {
      condition     = startswith(var.takeoff_image, "${var.region}-docker.pkg.dev/${var.project_id}/gravelworks-takeoff/")
      error_message = "Provide an immutable image in this project's Takeoff Artifact Registry repository."
    }
  }
  depends_on = [
    google_storage_bucket_iam_member.takeoff_input_reader,
    google_storage_bucket_iam_member.takeoff_result_writer,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "takeoff_task_invoker" {
  count    = var.enable_takeoff_worker ? 1 : 0
  name     = google_cloud_run_v2_service.takeoff_worker[0].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.takeoff_task_signer.email}"
}

resource "google_project_service_identity" "storage" {
  provider   = google-beta
  project    = var.project_id
  service    = "storage.googleapis.com"
  depends_on = [google_project_service.api]
}

resource "google_project_iam_member" "eventarc_receiver" {
  count   = var.enable_takeoff_eventarc ? 1 : 0
  project = var.project_id
  role    = "roles/eventarc.eventReceiver"
  member  = "serviceAccount:${google_service_account.eventarc[0].email}"
}

resource "google_cloud_run_v2_service_iam_member" "eventarc_invoker" {
  count    = var.enable_takeoff_eventarc ? 1 : 0
  name     = var.result_receiver_service
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.eventarc[0].email}"
}

resource "google_project_iam_member" "storage_pubsub_publisher" {
  count   = var.enable_takeoff_eventarc ? 1 : 0
  project = var.project_id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_project_service_identity.storage.email}"
}

resource "google_eventarc_trigger" "takeoff_result" {
  count    = var.enable_takeoff_eventarc ? 1 : 0
  name     = "takeoff-result-finalized"
  location = var.region

  matching_criteria {
    attribute = "type"
    value     = "google.cloud.storage.object.v1.finalized"
  }
  matching_criteria {
    attribute = "bucket"
    value     = google_storage_bucket.takeoff_results.name
  }

  destination {
    cloud_run_service {
      service = var.result_receiver_service
      region  = var.region
      path    = var.result_receiver_path
    }
  }
  service_account = google_service_account.eventarc[0].email
  depends_on = [
    google_project_service_identity.storage,
    google_project_iam_member.eventarc_receiver,
    google_cloud_run_v2_service_iam_member.eventarc_invoker,
  ]
}
