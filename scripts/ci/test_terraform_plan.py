"""Check that cloud-safety policy fails closed for significant plan changes."""
import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).with_name('check-terraform-plan.py')
spec = importlib.util.spec_from_file_location('plan_guard', path)
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def plan(kind, after, actions=None):
    return {'resource_changes': [{'type': kind, 'address': kind + '.example', 'change': {'after': after, 'actions': actions or ['create']}}]}


class TerraformPlanTest(unittest.TestCase):
    def test_allows_iap_service_and_private_bucket(self):
        guard.check(plan('google_cloud_run_v2_service', {'iap_enabled': True}))
        guard.check(plan('google_storage_bucket', {'public_access_prevention': 'enforced'}))

    def test_rejects_missing_iap(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_service', {'iap_enabled': False}))

    def test_allows_internal_takeoff_api_without_iap_only_by_name(self):
        guard.check(plan('google_cloud_run_v2_service', {'iap_enabled': False, 'name': 'gravelworks-takeoff-api'}))
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_service', {'iap_enabled': False, 'name': 'gravelworks'}))

    def test_rejects_public_invoker_on_internal_api(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_service_iam_member', {'name': 'gravelworks-takeoff-api', 'member': 'allUsers'}))

    def test_rejects_public_bucket(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_storage_bucket', {'public_access_prevention': 'inherited'}))

    def test_rejects_public_iam_member_and_encoded_policy(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_service_iam_member', {'member': 'allUsers'}))
        with self.assertRaises(ValueError):
            guard.check(plan('google_project_iam_policy', {'policy_data': '{"bindings":[{"members":["allAuthenticatedUsers"]}]}'}))

    def test_rejects_replacement_of_sql(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_sql_database_instance', {}, ['delete', 'create']))

    def test_rejects_public_job_invoker(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_job_iam_member', {'name': 'gravelworks-cubicacion', 'member': 'allUsers'}))

    def test_rejects_deleting_cubicacion_job(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_cloud_run_v2_job', {}, ['delete']))

    def test_rejects_service_account_keys(self):
        with self.assertRaises(ValueError):
            guard.check(plan('google_service_account_key', {}))


if __name__ == '__main__':
    unittest.main()
