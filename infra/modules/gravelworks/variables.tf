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

variable "takeoff_backend_url" {
  description = "URL of the private Cloud Run service with the real takeoff API. When set, /api and /cad are forwarded there with this service's ID token. Empty keeps the placeholder."
  type        = string
  default     = ""
  validation {
    condition     = var.takeoff_backend_url == "" || can(regex("^https://[a-z0-9.-]+\\.run\\.app$", var.takeoff_backend_url))
    error_message = "takeoff_backend_url must be empty or an https://….run.app URL without a path."
  }
}

variable "enable_takeoff" {
  type        = bool
  description = "Create the private takeoff API service and the GitHub trust for maramir6/gravelworks-takeoff."
  default     = false
}

variable "takeoff_github_repository_id" {
  type        = string
  description = "Numeric GitHub ID of the takeoff repository (not its name)."
  default     = ""
}

variable "takeoff_github_owner_id" {
  type        = string
  description = "Numeric GitHub ID of the takeoff repository owner."
  default     = ""
}

variable "takeoff_github_workflow_ref" {
  type        = string
  description = "Exact workflow_ref claim of the takeoff deployment workflow, e.g. OWNER/REPO/.github/workflows/deploy-gcp.yml@refs/heads/dev."
  default     = ""
}

variable "takeoff_image" {
  type        = string
  description = "Image for the first creation of the takeoff service; later images come from the takeoff workflow."
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "takeoff_assistant_backend" {
  type        = string
  description = "Assistant backend of the takeoff API: anthropic or openai."
  default     = "anthropic"
  validation {
    condition     = contains(["anthropic", "openai"], var.takeoff_assistant_backend)
    error_message = "takeoff_assistant_backend must be anthropic or openai."
  }
}

variable "enable_takeoff_cubicacion_job" {
  type        = bool
  description = "Provision the on-demand private Cloud Run Job for takeoff batch revisions (no scheduler). Requires takeoff and Cloud SQL."
  default     = false
}

variable "takeoff_presupuesto_sin_aprobacion" {
  type        = bool
  description = "Demo only: the takeoff budget values the proposed quantity of a partida without professional approval or inclusion (GW_PRESUPUESTO_SIN_APROBACION=1). The offer still cannot be frozen while inclusions are pending."
  default     = false
}

variable "takeoff_openai_model" {
  type        = string
  description = "OpenAI model ID used by the takeoff API and batch Job."
  default     = "gpt-6.3-astra"
  validation {
    condition     = can(regex("^[A-Za-z0-9._-]+$", var.takeoff_openai_model))
    error_message = "takeoff_openai_model must be a model ID."
  }
}

variable "takeoff_openai_price_input" {
  type        = number
  description = "Verified OpenAI uncached input rate in USD per million tokens. Null omits the rate."
  default     = null
  validation {
    condition     = var.takeoff_openai_price_input == null ? true : var.takeoff_openai_price_input > 0
    error_message = "The input token rate must be positive."
  }
}

variable "takeoff_openai_price_output" {
  type        = number
  description = "Verified OpenAI output rate in USD per million tokens. Null omits the rate."
  default     = null
  validation {
    condition     = var.takeoff_openai_price_output == null ? true : var.takeoff_openai_price_output > 0
    error_message = "The output token rate must be positive."
  }
}

variable "takeoff_openai_price_cached_input" {
  type        = number
  description = "Verified OpenAI cached input rate in USD per million tokens. Null omits the rate."
  default     = null
  validation {
    condition     = var.takeoff_openai_price_cached_input == null ? true : var.takeoff_openai_price_cached_input >= 0
    error_message = "The cached input token rate cannot be negative."
  }
}

variable "takeoff_cubicacion_job_openai_model" {
  type        = string
  description = "OpenAI model ID of the batch cubicacion Job only. Null uses takeoff_openai_model, as the API does."
  default     = null
  validation {
    condition     = var.takeoff_cubicacion_job_openai_model == null ? true : can(regex("^[A-Za-z0-9._-]+$", var.takeoff_cubicacion_job_openai_model))
    error_message = "takeoff_cubicacion_job_openai_model must be a model ID."
  }
}

variable "takeoff_cubicacion_job_openai_price_input" {
  type        = number
  description = "Verified input rate of the Job model in USD per million tokens. Used only when the Job has its own model."
  default     = null
  validation {
    condition     = var.takeoff_cubicacion_job_openai_price_input == null ? true : var.takeoff_cubicacion_job_openai_price_input > 0
    error_message = "The input token rate must be positive."
  }
}

variable "takeoff_cubicacion_job_openai_price_output" {
  type        = number
  description = "Verified output rate of the Job model in USD per million tokens. Used only when the Job has its own model."
  default     = null
  validation {
    condition     = var.takeoff_cubicacion_job_openai_price_output == null ? true : var.takeoff_cubicacion_job_openai_price_output > 0
    error_message = "The output token rate must be positive."
  }
}

variable "takeoff_cubicacion_job_openai_price_cached_input" {
  type        = number
  description = "Verified cached input rate of the Job model in USD per million tokens. Used only when the Job has its own model."
  default     = null
  validation {
    condition     = var.takeoff_cubicacion_job_openai_price_cached_input == null ? true : var.takeoff_cubicacion_job_openai_price_cached_input >= 0
    error_message = "The cached input token rate cannot be negative."
  }
}
