output "artifact_repository" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "files_bucket" {
  value = google_storage_bucket.files.name
}

output "cloud_sql_connection_name" {
  value = try(google_sql_database_instance.postgres[0].connection_name, null)
}

output "workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "deployer_service_account" {
  value = google_service_account.deployer.email
}

output "service_url" {
  value = try(google_cloud_run_v2_service.app[0].uri, null)
}
