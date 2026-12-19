resource "google_project_service" "budget_api" {
  service            = "billingbudgets.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "pubsub_api" {
  service            = "pubsub.googleapis.com"
  disable_on_destroy = false
}

resource "google_pubsub_topic" "budget" {
  name       = "gravelworks-budget-monitor"
  depends_on = [google_project_service.pubsub_api]
}

resource "google_pubsub_subscription" "budget_worker" {
  name                       = "gravelworks-budget-monitor-worker"
  topic                      = google_pubsub_topic.budget.name
  ack_deadline_seconds       = 10
  message_retention_duration = "604800s"
  expiration_policy { ttl = "" }
}

resource "google_pubsub_topic_iam_member" "billing_publisher" {
  topic  = google_pubsub_topic.budget.name
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:billing-budget-alert@system.gserviceaccount.com"
}

resource "google_billing_budget" "combined" {
  billing_account = var.billing_account_id
  display_name    = "GravelWorks dev and prod combined monthly"
  budget_filter {
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
    projects               = ["projects/${var.dev_project_number}", "projects/${var.prod_project_number}"]
  }
  amount {
    specified_amount {
      currency_code = "CLP"
      units         = tostring(var.alert_amount_clp)
    }
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 5.0
    spend_basis       = "CURRENT_SPEND"
  }
  all_updates_rule {
    pubsub_topic                   = google_pubsub_topic.budget.id
    schema_version                 = "1.0"
    disable_default_iam_recipients = false
  }
  depends_on = [google_project_service.budget_api, google_pubsub_topic_iam_member.billing_publisher]
}
