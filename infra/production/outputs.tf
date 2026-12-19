output "artifact_repository" {
  value = module.app.artifact_repository
}

output "files_bucket" {
  value = module.app.files_bucket
}

output "cloud_sql_connection_name" {
  value = module.app.cloud_sql_connection_name
}

output "workload_identity_provider" {
  value = module.app.workload_identity_provider
}

output "deployer_service_account" {
  value = module.app.deployer_service_account
}

output "service_url" {
  value = module.app.service_url
}

output "takeoff_artifact_repository" {
  value = module.app.takeoff_artifact_repository
}

output "takeoff_inputs_bucket" {
  value = module.app.takeoff_inputs_bucket
}

output "takeoff_results_bucket" {
  value = module.app.takeoff_results_bucket
}

output "takeoff_queue" {
  value = module.app.takeoff_queue
}

output "takeoff_service_url" {
  value = module.app.takeoff_service_url
}

output "takeoff_deployer_service_account" {
  value = module.app.takeoff_deployer_service_account
}

output "takeoff_runtime_service_account" {
  value = module.app.takeoff_runtime_service_account
}

output "takeoff_task_signer_service_account" {
  value = module.app.takeoff_task_signer_service_account
}

output "takeoff_workload_identity_provider" {
  value = module.app.takeoff_workload_identity_provider
}
