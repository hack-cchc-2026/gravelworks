#!/usr/bin/env python3
"""Fail closed if the existing Cloud Run service is not private and IAP-protected."""
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request


def verify(service, policy, project_policy, project):
    if service.get('iapEnabled') is not True:
        raise ValueError('Cloud Run IAP is not enabled')
    if service.get('invokerIamDisabled') is True:
        raise ValueError('Cloud Run invoker IAM check is disabled')
    # These projects currently have no organization or folder. Do not silently
    # ignore inherited IAM if that changes; extend this check before deploying.
    if project.get('parent'):
        raise ValueError('Inherited project IAM is not verified')
    for current_policy in (policy, project_policy):
        for binding in current_policy.get('bindings', []):
            if {'allUsers', 'allAuthenticatedUsers'} & set(binding.get('members', [])):
                raise ValueError('Cloud Run or its project has a public IAM binding')


def request_json(url, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def main():
    project = os.environ['PROJECT_ID']
    region = os.environ['REGION']
    if not re.fullmatch(r'[a-z][a-z0-9-]{4,28}[a-z0-9]', project):
        raise ValueError('Invalid project ID')
    if not re.fullmatch(r'[a-z]+(?:-[a-z0-9]+)+[0-9]', region):
        raise ValueError('Invalid region')
    token = subprocess.run(['gcloud', 'auth', 'print-access-token', '--quiet'], check=True, text=True, capture_output=True, timeout=45).stdout.strip()
    if not token:
        raise ValueError('Google Cloud authentication failed')
    url = f'https://run.googleapis.com/v2/projects/{project}/locations/{region}/services/gravelworks'
    project_url = f'https://cloudresourcemanager.googleapis.com/v3/projects/{project}'
    verify(request_json(url, token), request_json(url + ':getIamPolicy', token),
           request_json(project_url + ':getIamPolicy', token, {}), request_json(project_url, token))
    print('Cloud Run IAP and IAM checks passed.')


if __name__ == '__main__':
    try:
        main()
    except (KeyError, ValueError, OSError, subprocess.SubprocessError, urllib.error.URLError):
        print('Cloud Run IAP or IAM verification failed; deployment stopped.', file=sys.stderr)
        sys.exit(1)
