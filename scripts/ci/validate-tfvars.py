#!/usr/bin/env python3
"""Fail closed before a CI identity applies environment-specific Terraform."""
import json
import math
import os
from pathlib import Path
import re
import sys


def fail(message):
    raise ValueError(message)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail('Duplicate JSON key in Terraform configuration')
        result[key] = value
    return result


def parse(name):
    value = json.loads(os.environ[name], object_pairs_hook=unique_object)
    if not isinstance(value, dict):
        fail('Terraform configuration must be a JSON object')
    return value


def main():
    branch = os.environ['DEPLOY_BRANCH']
    if branch not in ('dev', 'main'):
        fail('Unexpected deployment branch')
    project = os.environ['PROJECT_ID']
    region = os.environ['REGION']
    bucket = os.environ['TF_STATE_BUCKET']
    repo = os.environ['GITHUB_REPOSITORY']
    repo_id = os.environ['REPOSITORY_ID']
    owner_id = os.environ['OWNER_ID']
    if not re.fullmatch(r'[a-z][a-z0-9-]{4,28}[a-z0-9]', project):
        fail('Invalid project ID')
    if not re.fullmatch(r'[a-z]+(?:-[a-z0-9]+)+[0-9]', region):
        fail('Invalid region')
    if not re.fullmatch(r'[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]', bucket):
        fail('Invalid state bucket')
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        fail('Invalid repository')
    if not repo_id.isdigit() or not owner_id.isdigit():
        fail('Invalid repository or owner ID')

    bootstrap = parse('TF_BOOTSTRAP_CONFIG')
    app = parse('TF_APP_CONFIG')
    expected = {'project_id': project, 'region': region, 'github_repository_id': repo_id, 'github_owner_id': owner_id}
    for config in (bootstrap, app):
        if any(config.get(key) != value for key, value in expected.items()):
            fail('Terraform configuration does not match this environment')
    if bootstrap.get('github_repository') != repo or bootstrap.get('deployment_branch') != branch:
        fail('Bootstrap trust does not match this workflow')
    if bootstrap.get('state_bucket_name') != bucket or bootstrap.get('enable_ci_bindings') is not True:
        fail('Bootstrap state bucket or CI identity is not explicitly configured')
    workflow = 'deploy.yml' if branch == 'dev' else 'deploy-prod.yml'
    if app.get('github_workflow_ref') != f'{repo}/.github/workflows/{workflow}@refs/heads/{branch}':
        fail('Application OIDC trust does not match this environment')
    if app.get('enable_federation') is not True:
        fail('Application federation must be explicit')
    app.setdefault('enable_openai', False)
    if any(type(app.get(key)) is not bool for key in ('enable_service', 'enable_assistant', 'enable_openai', 'enable_database', 'enable_gcs_uploads')):
        fail('Application service, assistant, OpenAI, database, and upload settings must be booleans')
    if not isinstance(app.get('browser_origins'), list):
        fail('Browser origins must be explicit')
    app.setdefault('enable_takeoff', False)
    if type(app['enable_takeoff']) is not bool:
        fail('The takeoff setting must be a boolean')
    if app['enable_takeoff']:
        takeoff_repo_id = app.get('takeoff_github_repository_id')
        takeoff_owner_id = app.get('takeoff_github_owner_id')
        if not isinstance(takeoff_repo_id, str) or not takeoff_repo_id.isdigit() or takeoff_repo_id == repo_id:
            fail('The takeoff repository ID must be numeric and not this repository')
        if not isinstance(takeoff_owner_id, str) or not takeoff_owner_id.isdigit():
            fail('The takeoff owner ID must be numeric')
        takeoff_ref = app.get('takeoff_github_workflow_ref')
        if not isinstance(takeoff_ref, str) or not re.fullmatch(
                rf'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/\.github/workflows/deploy-gcp\.yml@refs/heads/{branch}', takeoff_ref):
            fail('Takeoff OIDC trust does not match this environment')
        if takeoff_ref.startswith(f'{repo}/'):
            fail('Takeoff OIDC trust must point to the takeoff repository')
    app.setdefault('enable_takeoff_cubicacion_job', False)
    job = app['enable_takeoff_cubicacion_job']
    if type(job) is not bool:
        fail('The cubicacion Job setting must be a boolean')
    if job and not (app['enable_takeoff'] and app['enable_database']):
        fail('The cubicacion Job requires takeoff and Cloud SQL')
    if job:
        image = app.get('takeoff_image')
        registry = f'{region}-docker.pkg.dev/{project}/gravelworks-takeoff/api'
        if not isinstance(image, str) or not re.fullmatch(re.escape(registry) + r'@sha256:[0-9a-f]{64}', image):
            fail('Bootstrap the cubicacion Job with the immutable takeoff API image digest')
    app.setdefault('takeoff_presupuesto_sin_aprobacion', False)
    if type(app['takeoff_presupuesto_sin_aprobacion']) is not bool:
        fail('The takeoff budget approval setting must be a boolean')
    takeoff_model = app.get('takeoff_openai_model', 'gpt-6.3-astra')
    if not isinstance(takeoff_model, str) or not re.fullmatch(r'[A-Za-z0-9._-]+', takeoff_model):
        fail('Invalid takeoff OpenAI model ID')
    backend = app.get('takeoff_assistant_backend', 'anthropic')
    if backend not in ('anthropic', 'openai') or (backend == 'openai' and not app['enable_openai']):
        fail('The takeoff OpenAI backend requires enable_openai')
    rates = [app.get('takeoff_openai_price_' + name) for name in ('input', 'output', 'cached_input')]
    if any(x is not None for x in rates):
        if not all(type(x) in (int, float) and math.isfinite(x) for x in rates):
            fail('Provide all three verified OpenAI rates as numbers in USD per million tokens')
        if rates[0] <= 0 or rates[1] <= 0 or rates[2] < 0:
            fail('Invalid OpenAI token rates')
    job_model = app.get('takeoff_cubicacion_job_openai_model')
    if job_model is not None and (not isinstance(job_model, str) or not re.fullmatch(r'[A-Za-z0-9._-]+', job_model)):
        fail('Invalid cubicacion Job OpenAI model ID')
    job_rates = [app.get('takeoff_cubicacion_job_openai_price_' + name) for name in ('input', 'output', 'cached_input')]
    if any(x is not None for x in job_rates):
        if not all(type(x) in (int, float) and math.isfinite(x) for x in job_rates):
            fail('Provide all three verified Job OpenAI rates as numbers in USD per million tokens')
        if job_rates[0] <= 0 or job_rates[1] <= 0 or job_rates[2] < 0:
            fail('Invalid Job OpenAI token rates')
    if app['enable_service'] and (not isinstance(app.get('iap_members'), list) or not app['iap_members'] or not app.get('image')):
        fail('An image and explicit IAP members are required for Cloud Run')

    configs = {'bootstrap.tfvars.json': bootstrap, 'app.tfvars.json': app}

    target = Path(os.environ['TF_PRIVATE_DIR'])
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name, config in configs.items():
        fd = os.open(target / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as output:
            json.dump(config, output)


if __name__ == '__main__':
    try:
        main()
    except (KeyError, ValueError, OSError) as error:
        print(f'Terraform input validation failed: {error}', file=sys.stderr)
        sys.exit(1)
