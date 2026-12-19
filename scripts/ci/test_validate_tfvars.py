"""Validate environment isolation without exposing actual Terraform inputs."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name('validate-tfvars.py')


class TerraformInputTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.base = {'project_id': 'example-project', 'region': 'us-central1', 'github_repository_id': '123', 'github_owner_id': '456'}
        self.bootstrap = {**self.base, 'github_repository': 'owner/repo', 'deployment_branch': 'dev', 'state_bucket_name': 'example-private-state', 'enable_ci_bindings': True}
        self.app = {**self.base, 'github_workflow_ref': 'owner/repo/.github/workflows/deploy.yml@refs/heads/dev', 'enable_federation': True, 'enable_service': False, 'enable_assistant': False, 'enable_openai': False, 'enable_database': False, 'enable_gcs_uploads': False, 'browser_origins': []}
        self.env = {**os.environ, 'PROJECT_ID': 'example-project', 'REGION': 'us-central1', 'TF_STATE_BUCKET': 'example-private-state', 'GITHUB_REPOSITORY': 'owner/repo', 'REPOSITORY_ID': '123', 'OWNER_ID': '456', 'DEPLOY_BRANCH': 'dev', 'TF_PRIVATE_DIR': str(self.root / 'private')}

    def run_validation(self):
        self.env['TF_BOOTSTRAP_CONFIG'] = json.dumps(self.bootstrap)
        self.env['TF_APP_CONFIG'] = json.dumps(self.app)
        return subprocess.run(['python3', str(SCRIPT)], env=self.env, text=True, capture_output=True)

    def test_valid_dev_inputs_create_private_files(self):
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)
        target = self.root / 'private' / 'app.tfvars.json'
        self.assertEqual(json.loads(target.read_text())['project_id'], 'example-project')
        self.assertEqual(target.stat().st_mode & 0o777, 0o600)

    def test_rejects_cross_project_configuration(self):
        self.app['project_id'] = 'different-project'
        self.assertNotEqual(self.run_validation().returncode, 0)
        self.assertFalse((self.root / 'private').exists())

    def test_rejects_missing_explicit_service_state(self):
        del self.app['enable_service']
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_defaults_missing_openai_flag_to_false(self):
        del self.app['enable_openai']
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)
        config = json.loads((self.root / 'private' / 'app.tfvars.json').read_text())
        self.assertIs(config['enable_openai'], False)

    def test_rejects_non_boolean_openai_flag(self):
        self.app['enable_openai'] = 'true'
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_cloud_run_without_iap_members(self):
        self.app.update(enable_service=True, image='example-image', iap_members=[])
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_wrong_workflow_for_branch(self):
        self.app['github_workflow_ref'] = 'owner/repo/.github/workflows/deploy-prod.yml@refs/heads/main'
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_takeoff_settings_default_to_disabled(self):
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)
        config = json.loads((self.root / 'private' / 'app.tfvars.json').read_text())
        self.assertIs(config['enable_takeoff_worker'], False)
        self.assertIs(config['enable_takeoff_eventarc'], False)
        self.assertIs(config['enable_takeoff_federation'], False)

    def test_rejects_takeoff_worker_without_immutable_project_image(self):
        self.app['enable_takeoff_worker'] = True
        self.app['takeoff_image'] = 'us-central1-docker.pkg.dev/other-project/gravelworks-takeoff/worker:latest'
        self.assertNotEqual(self.run_validation().returncode, 0)


if __name__ == '__main__':
    unittest.main()
