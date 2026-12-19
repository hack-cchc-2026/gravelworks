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
