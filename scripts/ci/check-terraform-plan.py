#!/usr/bin/env python3
"""Reject destructive or publicly accessible infrastructure plans in CI."""
import json
import sys

PROTECTED_TYPES = {
    'google_storage_bucket', 'google_sql_database_instance', 'google_cloud_run_v2_service',
    'google_cloud_tasks_queue', 'google_service_account',
    'google_iam_workload_identity_pool', 'google_iam_workload_identity_pool_provider',
}
PUBLIC_MEMBERS = {'allUsers', 'allAuthenticatedUsers'}


def has_public_member(value):
    if isinstance(value, dict):
        return any(has_public_member(child) for child in value.values())
    if isinstance(value, list):
        return any(has_public_member(child) for child in value)
    if isinstance(value, str):
        if value in PUBLIC_MEMBERS:
            return True
        if value.startswith('{'):
            try:
                return has_public_member(json.loads(value))
            except ValueError:
                return False
    return False


def check(plan):
    for resource in plan.get('resource_changes', []):
        kind = resource.get('type', '')
        address = resource.get('address', '<unknown>')
        change = resource.get('change', {})
        actions = change.get('actions', [])
        after = change.get('after') or {}
        if kind in PROTECTED_TYPES and 'delete' in actions:
            raise ValueError(f'Deleting or replacing a protected resource requires a separate manual review: {address}')
        if kind == 'google_service_account_key' and any(action in actions for action in ('create', 'update')):
            raise ValueError(f'Long-lived service-account keys are not allowed: {address}')
        if kind == 'google_cloud_run_v2_service' and after:
            service_name = after.get('name') or address.rsplit('.', 1)[-1]
            if service_name == 'gravelworks' and after.get('iap_enabled') is not True:
                raise ValueError(f'The user-facing GravelWorks service must have IAP enabled: {address}')
            if after.get('invoker_iam_disabled') is True:
                raise ValueError(f'Cloud Run IAM invocation must remain enabled: {address}')
        if kind == 'google_storage_bucket' and after and after.get('public_access_prevention') != 'enforced':
            raise ValueError(f'Storage public access prevention must be enforced: {address}')
        if '_iam_' in kind and after and has_public_member(after):
            raise ValueError(f'Public IAM grants are not allowed: {address}')


if __name__ == '__main__':
    try:
        with open(sys.argv[1]) as plan_file:
            check(json.load(plan_file))
    except (OSError, ValueError, IndexError) as error:
        print(f'Terraform plan rejected: {error}', file=sys.stderr)
        sys.exit(1)
