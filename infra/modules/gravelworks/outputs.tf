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

output "takeoff_service_url" {
  value = try(google_cloud_run_v2_service.takeoff[0].uri, null)
}

output "takeoff_workload_identity_provider" {
  value = try(google_iam_workload_identity_pool_provider.takeoff[0].name, null)
}

output "takeoff_deployer_service_account" {
  value = try(google_service_account.takeoff_deployer[0].email, null)
}

output "takeoff_artifact_repository" {
  value = try("${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.takeoff[0].repository_id}", null)
}

output "takeoff_cubicacion_job" {
  value = try(google_cloud_run_v2_job.takeoff_cubicacion[0].name, null)
}
