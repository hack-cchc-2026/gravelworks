#!/usr/bin/env python3
"""Fail-closed validation and review fingerprints for DEV bootstrap plans.

Never print raw values from an infrastructure plan, even when validation fails.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

DATABASE_TARGETS = frozenset((
    'module.app.google_sql_database_instance.postgres[0]',
    'module.app.google_sql_database.app[0]',
    'module.app.google_secret_manager_secret.database_url',
))


def review(plan, stage, commit):
    if stage not in ('database', 'app') or not re.fullmatch(r'[0-9a-f]{40}', commit):
        raise ValueError('Invalid DEV stage or commit')
    changes = plan.get('resource_changes')
    if not isinstance(changes, list):
        raise ValueError('Missing resource changes in Terraform plan')
    actionable = []
    for resource in changes:
        address = resource['address']
        change = resource['change']
        actions = change['actions']
        if actions == ['no-op'] or actions == ['read']:
            continue
        if actions not in (['create'], ['update']):
            raise ValueError('DEV bootstrap refuses deletes, replacements or unknown actions')
        if stage == 'database' and (address not in DATABASE_TARGETS or actions != ['create']):
            raise ValueError('Database stage permits only initial database or secret-metadata creation')
        if resource.get('mode') != 'managed':
            raise ValueError('Unexpected non-managed resource change')
        if stage == 'database' and resource.get('type') == 'google_sql_database_instance':
            settings = (change.get('after') or {}).get('settings') or []
            if len(settings) != 1 or not isinstance(settings[0], dict) or any(
                    settings[0].get(key) != expected for key, expected in (
                        ('edition', 'ENTERPRISE'), ('tier', 'db-f1-micro'),
                        ('availability_type', 'ZONAL'))):
                raise ValueError('DEV database requires explicit Enterprise, db-f1-micro and ZONAL')
        actionable.append(resource)
    payload = {'dev_commit': commit, 'stage': stage,
               'changes': sorted(actionable, key=lambda change: change['address'])}
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()).hexdigest(), actionable


def main():
    path, stage, commit = sys.argv[1:]
    fingerprint, changes = review(json.loads(Path(path).read_text()), stage, commit)
    print(f'DEV {stage} plan validated: {len(changes)} resource changes', file=sys.stderr)
    # Only resource types, never for_each keys, principal names, values or secrets.
    for item in sorted(changes, key=lambda x: x['type']):
        kind = item.get('type', '')
        if not re.fullmatch(r'[a-z0-9_]+', kind):
            raise ValueError('Unexpected Terraform resource type')
        print(f"  {item['change']['actions'][0]}: {kind}", file=sys.stderr)
        if kind == 'google_sql_database_instance':
            # These settings are non-sensitive capacity parameters only.
            for settings in (item['change'].get('after') or {}).get('settings', []):
                if not isinstance(settings, dict):
                    raise ValueError('Unexpected SQL settings')
                capacity = {key: settings.get(key) for key in (
                    'edition', 'tier', 'availability_type', 'disk_size', 'disk_type')}
                print(f"  Cloud SQL capacity: {capacity}", file=sys.stderr)
    print(f'Review fingerprint: {fingerprint}', file=sys.stderr)
    print(fingerprint)


if __name__ == '__main__':
    try:
        main()
    except (KeyError, ValueError, TypeError, OSError, IndexError):
        print('DEV staged plan validation failed. No changes applied.', file=sys.stderr)
        sys.exit(1)
