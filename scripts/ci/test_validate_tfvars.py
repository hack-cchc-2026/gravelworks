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

    def test_defaults_missing_budget_approval_flag_to_false(self):
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)
        config = json.loads((self.root / 'private' / 'app.tfvars.json').read_text())
        self.assertIs(config['takeoff_presupuesto_sin_aprobacion'], False)

    def test_rejects_non_boolean_budget_approval_flag(self):
        self.app['takeoff_presupuesto_sin_aprobacion'] = 'true'
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_cloud_run_without_iap_members(self):
        self.app.update(enable_service=True, image='example-image', iap_members=[])
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_wrong_workflow_for_branch(self):
        self.app['github_workflow_ref'] = 'owner/repo/.github/workflows/deploy-prod.yml@refs/heads/main'
        self.assertNotEqual(self.run_validation().returncode, 0)


    def enable_takeoff(self, **overrides):
        self.app.update({'enable_takeoff': True, 'takeoff_github_repository_id': '789', 'takeoff_github_owner_id': '456',
                         'takeoff_github_workflow_ref': 'other/takeoff/.github/workflows/deploy-gcp.yml@refs/heads/dev', **overrides})

    def test_defaults_missing_takeoff_flag_to_false(self):
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)
        config = json.loads((self.root / 'private' / 'app.tfvars.json').read_text())
        self.assertIs(config['enable_takeoff'], False)

    def test_accepts_takeoff_trust_for_this_branch(self):
        self.enable_takeoff()
        result = self.run_validation()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_rejects_takeoff_trust_for_other_branch(self):
        self.enable_takeoff(takeoff_github_workflow_ref='other/takeoff/.github/workflows/deploy-gcp.yml@refs/heads/main')
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_takeoff_trust_pointing_to_this_repository(self):
        self.enable_takeoff(takeoff_github_repository_id='123')
        self.assertNotEqual(self.run_validation().returncode, 0)
        self.enable_takeoff(takeoff_github_workflow_ref='owner/repo/.github/workflows/deploy-gcp.yml@refs/heads/dev')
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_non_numeric_takeoff_ids(self):
        self.enable_takeoff(takeoff_github_owner_id='maramir6')
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_defaults_cubicacion_job_off(self):
        self.assertEqual(self.run_validation().returncode, 0)
        config = json.loads((self.root / 'private' / 'app.tfvars.json').read_text())
        self.assertIs(config['enable_takeoff_cubicacion_job'], False)

    def test_rejects_job_without_takeoff(self):
        self.app.update(enable_takeoff_cubicacion_job=True, enable_database=True)
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_job_without_database(self):
        self.enable_takeoff(enable_takeoff_cubicacion_job=True)
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_accepts_openai_job_with_no_rates_for_fail_closed_runtime(self):
        self.enable_takeoff(enable_takeoff_cubicacion_job=True, enable_database=True,
                            takeoff_image='us-central1-docker.pkg.dev/example-project/gravelworks-takeoff/api@sha256:' + 'a' * 64,
                            enable_openai=True, takeoff_assistant_backend='openai')
        self.assertEqual(self.run_validation().returncode, 0)

    def test_accepts_explicit_verified_rate_triplet(self):
        self.enable_takeoff(enable_takeoff_cubicacion_job=True, enable_database=True,
                            takeoff_image='us-central1-docker.pkg.dev/example-project/gravelworks-takeoff/api@sha256:' + 'a' * 64,
                            enable_openai=True, takeoff_assistant_backend='openai',
                            takeoff_openai_price_input=1.5, takeoff_openai_price_output=9,
                            takeoff_openai_price_cached_input=0.5)
        self.assertEqual(self.run_validation().returncode, 0)

    def test_rejects_incomplete_rate_triplet(self):
        self.app.update(takeoff_openai_price_input=1.5)
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_invalid_rates(self):
        self.app.update(takeoff_openai_price_input=1, takeoff_openai_price_output=-1,
                        takeoff_openai_price_cached_input=0)
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_accepts_job_with_its_own_model_and_rates(self):
        self.enable_takeoff(enable_takeoff_cubicacion_job=True, enable_database=True,
                            takeoff_image='us-central1-docker.pkg.dev/example-project/gravelworks-takeoff/api@sha256:' + 'a' * 64,
                            enable_openai=True, takeoff_assistant_backend='openai',
                            takeoff_cubicacion_job_openai_model='gpt-6-luna',
                            takeoff_cubicacion_job_openai_price_input=0.1,
                            takeoff_cubicacion_job_openai_price_output=0.5,
                            takeoff_cubicacion_job_openai_price_cached_input=0.01)
        self.assertEqual(self.run_validation().returncode, 0)

    def test_rejects_invalid_job_model_id(self):
        self.app.update(takeoff_cubicacion_job_openai_model='gpt 6/luna')
        self.assertNotEqual(self.run_validation().returncode, 0)

    def test_rejects_incomplete_or_invalid_job_rates(self):
        self.app.update(takeoff_cubicacion_job_openai_price_input=0.1)
        self.assertNotEqual(self.run_validation().returncode, 0)
        self.app.update(takeoff_cubicacion_job_openai_price_input=0.1, takeoff_cubicacion_job_openai_price_output=-1,
                        takeoff_cubicacion_job_openai_price_cached_input=0)
        self.assertNotEqual(self.run_validation().returncode, 0)

if __name__ == '__main__':
    unittest.main()
