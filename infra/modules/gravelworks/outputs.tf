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

output "takeoff_artifact_repository" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.takeoff.repository_id}"
}

output "takeoff_results_bucket" {
  value = google_storage_bucket.takeoff_results.name
}

output "takeoff_inputs_bucket" {
  value = google_storage_bucket.takeoff_inputs.name
}

output "takeoff_queue" {
  value = google_cloud_tasks_queue.takeoff.name
}

output "takeoff_service_url" {
  value = try(google_cloud_run_v2_service.takeoff_worker[0].uri, null)
}

output "takeoff_deployer_service_account" {
  value = google_service_account.takeoff_deployer.email
}

output "takeoff_runtime_service_account" {
  value = google_service_account.takeoff_runtime.email
}

output "takeoff_task_signer_service_account" {
  value = google_service_account.takeoff_task_signer.email
}

output "takeoff_workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.takeoff_github.name
}
