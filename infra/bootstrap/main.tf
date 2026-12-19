locals {
  apis = toset([
    "cloudresourcemanager.googleapis.com", "iam.googleapis.com", "iamcredentials.googleapis.com",
    "serviceusage.googleapis.com", "sts.googleapis.com", "storage.googleapis.com",
  ])
  workflow_name = var.deployment_branch == "dev" ? "terraform.yml" : "terraform-prod.yml"
  # Project IAM administration is powerful: a trusted branch writer can change
  # these permissions. This identity is separate from the image deployer.
  terraform_roles = toset([
    "roles/artifactregistry.admin", "roles/cloudsql.admin", "roles/iam.serviceAccountAdmin",
    "roles/iam.serviceAccountUser", "roles/iam.workloadIdentityPoolAdmin", "roles/iap.admin",
    "roles/resourcemanager.projectIamAdmin", "roles/run.admin", "roles/secretmanager.admin",
    "roles/serviceusage.serviceUsageAdmin", "roles/storage.admin",
  ])
}

resource "google_project_service" "bootstrap" {
  for_each           = local.apis
  service            = each.value
  disable_on_destroy = false
}

resource "google_storage_bucket" "state" {
  name                        = var.state_bucket_name
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  lifecycle { prevent_destroy = true }
  depends_on = [google_project_service.bootstrap]
}

resource "google_service_account" "terraform" {
  account_id   = "gravelworks-terraform"
  display_name = "GravelWorks Terraform CI"
  depends_on   = [google_project_service.bootstrap]
}

resource "google_iam_workload_identity_pool" "terraform" {
  workload_identity_pool_id = "gravelworks-terraform"
  display_name              = "GravelWorks Terraform CI"
  depends_on                = [google_project_service.bootstrap]
}

resource "google_iam_workload_identity_pool_provider" "terraform" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.terraform.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "Terraform workflow only"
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
    "assertion.workflow_ref == '${var.github_repository}/.github/workflows/${local.workflow_name}@refs/heads/${var.deployment_branch}'",
    "assertion.event_name in ['push', 'workflow_dispatch']",
  ])
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
}

resource "google_service_account_iam_member" "federated" {
  count              = var.enable_ci_bindings ? 1 : 0
  service_account_id = google_service_account.terraform.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.terraform.name}/attribute.repository_id/${var.github_repository_id}"
}

resource "google_project_iam_member" "terraform" {
  for_each = var.enable_ci_bindings ? local.terraform_roles : toset([])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.terraform.email}"
}

resource "google_billing_account_iam_member" "budgets" {
  count              = var.enable_ci_bindings && var.manage_billing_budget ? 1 : 0
  billing_account_id = var.billing_account_id
  role               = "roles/billing.costsManager"
  member             = "serviceAccount:${google_service_account.terraform.email}"
  lifecycle {
    precondition {
      condition     = var.deployment_branch == "dev" && var.billing_account_id != ""
      error_message = "Billing-budget management is restricted to the development bootstrap."
    }
  }
}
