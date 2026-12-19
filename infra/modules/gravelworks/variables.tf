variable "project_id" {
  type        = string
  description = "Existing billed Google Cloud project."
}

variable "region" {
  type        = string
  description = "Google Cloud region for the application and data."
  default     = "us-central1"
}

variable "github_repository_id" {
  type        = string
  description = "Immutable numeric GitHub repository ID."
  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "Use the numeric repository ID."
  }
}

variable "github_owner_id" {
  type        = string
  description = "Immutable numeric GitHub owner ID."
  validation {
    condition     = can(regex("^[0-9]+$", var.github_owner_id))
    error_message = "Use the numeric GitHub owner ID."
  }
}

variable "github_workflow_ref" {
  type        = string
  description = "Exact GitHub workflow_ref claim, including its branch."
  validation {
    condition     = can(regex("^.+/\\.github/workflows/deploy(-prod)?\\.yml@refs/heads/(dev|main)$", var.github_workflow_ref))
    error_message = "Use the approved deployment workflow on dev or main."
  }
}

variable "browser_origins" {
  type        = set(string)
  description = "Exact HTTPS frontend origins allowed to PUT to the private bucket. Set after the Cloud Run URL is known."
  default     = []
  validation {
    condition     = alltrue([for origin in var.browser_origins : can(regex("^https://[A-Za-z0-9.-]+$", origin))])
    error_message = "Each origin must be an exact HTTPS origin with no path or wildcard."
  }
}

variable "enable_service" {
  type        = bool
  description = "Create Cloud Run only after the image, database secret and IAP setup are ready."
  default     = false
}

variable "image" {
  type        = string
  description = "Immutable Artifact Registry image digest for the combined application."
  default     = ""
  validation {
    condition     = var.image == "" || can(regex("^[a-z0-9.-]+-docker\\.pkg\\.dev/.+@sha256:[0-9a-f]{64}$", var.image))
    error_message = "The image must be an Artifact Registry URL pinned to a sha256 digest."
  }
}

variable "iap_members" {
  type        = set(string)
  description = "Explicit user: or group: principals authorized to access the application."
  default     = []
  validation {
    condition     = alltrue([for member in var.iap_members : can(regex("^(user|group):[^ @]+@[^ @]+$", member))])
    error_message = "Only explicit user:email or group:email principals are permitted."
  }
}

variable "enable_federation" {
  type        = bool
  description = "Grant the restricted GitHub workflow permission to impersonate the deployer."
  default     = false
}

variable "enable_assistant" {
  type        = bool
  description = "Mount the Anthropic API key secret after its version is created outside Terraform."
  default     = false
}

variable "enable_openai" {
  type        = bool
  description = "Mount the OpenAI API key secret after its version is created outside Terraform."
  default     = false
}

variable "deployment_branch" {
  type = string
  validation {
    condition     = contains(["dev", "main"], var.deployment_branch)
    error_message = "The deployment branch must be dev or main."
  }
}

variable "enable_database" {
  type        = bool
  description = "Provision and attach Cloud SQL when the real backend needs it."
  default     = false
}

variable "enable_gcs_uploads" {
  type        = bool
  description = "Grant bucket access and signing only when uploads are implemented."
  default     = false
}

variable "takeoff_repository_id" {
  type        = string
  description = "Verified immutable GitHub repository ID for maramir6/gravelworks-takeoff."
  default     = "1499579713"
}

variable "takeoff_owner_id" {
  type        = string
  description = "Verified immutable GitHub owner ID for maramir6."
  default     = "17615786"
}

variable "takeoff_development_workflow_ref" {
  type        = string
  description = "Exact OIDC workflow ref trusted for Takeoff development deployment."
  default     = "maramir6/gravelworks-takeoff/.github/workflows/deploy.yml@refs/heads/dev"
}

variable "takeoff_production_workflow_ref" {
  type        = string
  description = "Exact OIDC workflow ref trusted for Takeoff production deployment."
  default     = "maramir6/gravelworks-takeoff/.github/workflows/deploy-prod.yml@refs/heads/main"
}

variable "enable_takeoff_worker" {
  type        = bool
  description = "Create the authenticated Takeoff Cloud Run service after its image is available."
  default     = false
}

variable "takeoff_image" {
  type        = string
  description = "Immutable Takeoff image digest in this project's gravelworks-takeoff repository."
  default     = ""
  validation {
    condition     = var.takeoff_image == "" || can(regex("^[a-z0-9.-]+-docker\\.pkg\\.dev/.+@sha256:[0-9a-f]{64}$", var.takeoff_image))
    error_message = "The Takeoff image must be pinned to an Artifact Registry sha256 digest."
  }
}

variable "enable_takeoff_eventarc" {
  type        = bool
  description = "Create the result-object Eventarc trigger after the GravelWorks receiver route is deployed."
  default     = false
}

variable "enable_takeoff_federation" {
  type        = bool
  description = "Grant the exact Takeoff dev/prod GitHub workflows permission to impersonate their deployer."
  default     = false
}

variable "result_receiver_service" {
  type        = string
  description = "GravelWorks Cloud Run service receiving finalized result events."
  default     = "gravelworks"
}

variable "result_receiver_path" {
  type        = string
  description = "Application-owned authenticated result-event route."
  default     = "/api/internal/takeoff/results"
}
