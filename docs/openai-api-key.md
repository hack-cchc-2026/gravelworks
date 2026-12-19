# Enable the OpenAI API key for Cloud Run

This guide describes how to provision the OpenAI key for the **backend runtime** without putting the key in Git, Terraform configuration, Terraform state, or GitHub Actions configuration. The frontend must never receive this key.

> This only configures secret delivery. It does not implement an OpenAI request: the current backend must be updated to read `OPENAI_API_KEY` and use it for cubicaciones before the feature can call OpenAI.

## Prerequisites

- The infrastructure change that creates `gravelworks-openai-api-key` is merged into `dev`.
- An authorized operator can update the development Terraform configuration and add secret versions in the target Google Cloud project.
- The operator knows the target `PROJECT_ID` and has `gcloud` configured for that project.
- If Terraform is applied by GitHub Actions, the repository has the development **Actions variable** `GCP_TF_APP_CONFIG` and `GCP_TF_AUTO_APPLY` configured as described in [the infrastructure guide](../infra/README.md#estrategia-de-entrega-y-modelo-de-confianza).

## Procedure

### 1. Configure the flag as explicitly disabled

The Terraform CI validator accepts an omitted `enable_openai` field and safely defaults it to `false`, so existing GitHub Actions configuration continues working with OpenAI disabled. You may add `"enable_openai": false` to `GCP_TF_APP_CONFIG` explicitly, but it is not required. Preserve the other environment-specific fields. Never put the API key in this JSON.

If your team applies Terraform locally instead, ensure the private, ignored `infra/terraform/dev.tfvars` contains:

```hcl
enable_openai = false
```

### 2. Apply once to create the Secret Manager entry

Run the normal reviewed development Terraform apply with `enable_openai` set to `false`. This creates the `gravelworks-openai-api-key` Secret Manager resource without granting the Cloud Run runtime account access to it or injecting it into the service. Follow the team's usual approval and state-handling process; see [Infrastructure](../infra/README.md#aplicación-por-etapas).

Do not continue until the Terraform apply succeeds and the secret exists in the intended Google Cloud project.

### 3. Add the key as a Secret Manager version

In a trusted interactive shell, add a new version through stdin. The following bash command prompts without echoing the key and does not put its value in shell history or the `gcloud` arguments:

```sh
read -r -s -p 'OpenAI API key: ' OPENAI_API_KEY; echo
printf '%s' "$OPENAI_API_KEY" | gcloud secrets versions add gravelworks-openai-api-key --data-file=- --project=PROJECT_ID
unset OPENAI_API_KEY
```

Replace `PROJECT_ID` with the intended project ID. Do not paste the key into chat, a terminal command, a file in the repository, or Terraform/GitHub configuration. Confirm the command succeeds without printing or logging the value.

### 4. Enable access and the Cloud Run environment variable

Change `enable_openai` to `true` in the development Terraform app configuration:

- For GitHub Actions, update `GCP_TF_APP_CONFIG` to set `"enable_openai": true`, preserving the other fields and still excluding the key value.
- For local Terraform, set `enable_openai = true` in the ignored `infra/terraform/dev.tfvars`.

Run the normal reviewed Terraform apply. With the flag enabled, Terraform grants `roles/secretmanager.secretAccessor` **on this specific secret** to the `gravelworks-run` runtime service account, and configures the Cloud Run container environment variable `OPENAI_API_KEY` to reference version `latest`. Cloud Run creates a new revision to apply that service configuration.

### 5. Verify and keep the key protected

- Verify the Terraform apply and Cloud Run revision succeeded. Do not print the key to test it.
- Confirm the frontend bundle and API responses never contain the key. Only backend code should read `OPENAI_API_KEY`.
- Avoid logging environment variables, request headers, or provider errors that might contain credentials.
- Limit who can administer Secret Manager, change Cloud Run service configuration, or deploy backend code. A principal able to deploy code under the runtime identity could potentially read and exfiltrate the key.
- Rotate by adding a new Secret Manager version and arranging a Cloud Run instance restart/revision so the environment variable is read again. If access should be disabled, set `enable_openai = false` and apply; this removes the runtime IAM grant and env mapping. Disable or destroy secret versions only under the team's secret-retention procedure.

## Environments

This guide covers development (`dev`). Production uses an independent Terraform state and the corresponding `PROD_GCP_TF_APP_CONFIG`, production project, and `infra/production` configuration. Repeat the same two-phase process in production only after the production project and release are explicitly approved; never reuse development credentials or state.
