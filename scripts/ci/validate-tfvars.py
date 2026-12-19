#!/usr/bin/env python3
"""Fail closed before a CI identity applies environment-specific Terraform."""
import json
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
    boolean_settings = (
        'enable_service', 'enable_assistant', 'enable_openai', 'enable_database', 'enable_gcs_uploads',
        'enable_takeoff_worker', 'enable_takeoff_eventarc', 'enable_takeoff_federation',
    )
    app.setdefault('enable_openai', False)
    app.setdefault('enable_takeoff_worker', False)
    app.setdefault('enable_takeoff_eventarc', False)
    app.setdefault('enable_takeoff_federation', False)
    if any(type(app.get(key)) is not bool for key in boolean_settings):
        fail('Application and Takeoff feature settings must be booleans')
    if not isinstance(app.get('browser_origins'), list):
        fail('Browser origins must be explicit')
    if app['enable_service'] and (not isinstance(app.get('iap_members'), list) or not app['iap_members'] or not app.get('image')):
        fail('An image and explicit IAP members are required for GravelWorks Cloud Run')
    if app['enable_takeoff_worker']:
        image = app.get('takeoff_image', '')
        expected_prefix = f"{region}-docker.pkg.dev/{project}/gravelworks-takeoff/"
        if not isinstance(image, str) or not image.startswith(expected_prefix) or not re.search(r'@sha256:[0-9a-f]{64}$', image):
            fail('An immutable Takeoff image in the environment Artifact Registry is required')
    if app['enable_takeoff_eventarc'] and (not isinstance(app.get('result_receiver_service'), str) or not app.get('result_receiver_service')):
        fail('An explicit GravelWorks result receiver service is required for Eventarc')
    app.setdefault('takeoff_repository_id', '1499579713')
    app.setdefault('takeoff_owner_id', '17615786')
    app.setdefault('takeoff_development_workflow_ref', 'maramir6/gravelworks-takeoff/.github/workflows/deploy.yml@refs/heads/dev')
    app.setdefault('takeoff_production_workflow_ref', 'maramir6/gravelworks-takeoff/.github/workflows/deploy-prod.yml@refs/heads/main')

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
