module "app" {
  source               = "../modules/gravelworks"
  project_id           = var.project_id
  region               = var.region
  github_repository_id = var.github_repository_id
  github_owner_id      = var.github_owner_id
  github_workflow_ref  = var.github_workflow_ref
  deployment_branch    = "main"
  browser_origins      = var.browser_origins
  enable_service       = var.enable_service
  image                = var.image
  iap_members          = var.iap_members
  enable_federation    = var.enable_federation
  enable_assistant     = var.enable_assistant
  enable_openai        = var.enable_openai
  enable_database      = var.enable_database
  enable_gcs_uploads   = var.enable_gcs_uploads
}
