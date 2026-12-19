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
    if type(bootstrap.get('manage_billing_budget')) is not bool:
        fail('Bootstrap billing management must be explicit')
    if branch == 'main' and bootstrap['manage_billing_budget']:
        fail('Production must not manage the shared billing budget')
    workflow = 'deploy.yml' if branch == 'dev' else 'deploy-prod.yml'
    if app.get('github_workflow_ref') != f'{repo}/.github/workflows/{workflow}@refs/heads/{branch}':
        fail('Application OIDC trust does not match this environment')
    if app.get('enable_federation') is not True:
        fail('Application federation must be explicit')
    if any(type(app.get(key)) is not bool for key in ('enable_service', 'enable_assistant', 'enable_database', 'enable_gcs_uploads')):
        fail('Application service, assistant, database, and upload settings must be explicit')
    if not isinstance(app.get('browser_origins'), list):
        fail('Browser origins must be explicit')
    if app['enable_service'] and (not isinstance(app.get('iap_members'), list) or not app['iap_members'] or not app.get('image')):
        fail('An image and explicit IAP members are required for Cloud Run')

    configs = {'bootstrap.tfvars.json': bootstrap, 'app.tfvars.json': app}
    if os.environ.get('TF_BILLING_ENABLED') == 'true':
        if branch != 'dev' or bootstrap['manage_billing_budget'] is not True:
            fail('Shared billing can only be managed by development CI')
        billing = parse('TF_BILLING_CONFIG')
        if billing.get('dev_project_id') != project or billing.get('region') != region:
            fail('Billing configuration does not match development')
        if billing.get('billing_account_id') != bootstrap.get('billing_account_id'):
            fail('Billing account does not match bootstrap')
        configs['billing.tfvars.json'] = billing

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
