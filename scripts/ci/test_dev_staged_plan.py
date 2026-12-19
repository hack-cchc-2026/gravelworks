"""Safety checks for guarded development Terraform dispatch."""
import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).with_name('dev-staged-plan.py')
spec = importlib.util.spec_from_file_location('dev_stage', path)
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)
COMMIT = 'a' * 40


def resource(address, actions=None, value=1):
    return {
        'address': address,
        'mode': 'managed',
        'type': address.split('.')[-2],
        'change': {'actions': actions or ['create'], 'after': {'example': value}},
    }


class StagedPlanTest(unittest.TestCase):
    def test_database_only_creates_three_targets(self):
        resources = [resource(address) for address in stage.DATABASE_TARGETS]
        fingerprint, changes = stage.review({'resource_changes': resources}, 'database', COMMIT)
        self.assertEqual(64, len(fingerprint))
        self.assertEqual(3, len(changes))
        self.assertEqual(fingerprint, stage.review(
            {'resource_changes': list(reversed(resources))}, 'database', COMMIT)[0])

    def test_rejects_out_of_scope_create_even_if_not_public(self):
        with self.assertRaises(ValueError):
            stage.review({'resource_changes': [resource('module.app.google_cloud_run_v2_service.gateway')]},
                         'database', COMMIT)

    def test_rejects_existing_database_modification(self):
        for action in ('update', 'delete'):
            with self.subTest(action=action), self.assertRaises(ValueError):
                stage.review({'resource_changes': [resource(next(iter(stage.DATABASE_TARGETS)), [action])]},
                             'database', COMMIT)

    def test_unchanged_database_is_no_op(self):
        fingerprint, changes = stage.review({'resource_changes': [
            resource(address, ['no-op']) for address in stage.DATABASE_TARGETS]}, 'database', COMMIT)
        self.assertEqual([], changes)
        self.assertEqual(64, len(fingerprint))

    def test_app_never_deletes_or_replaces(self):
        for actions in (['delete'], ['delete', 'create'], ['create', 'delete']):
            with self.subTest(actions=actions), self.assertRaises(ValueError):
                stage.review({'resource_changes': [resource('google_project_iam_member.service', actions)]},
                             'app', COMMIT)

    def test_fingerprint_binds_changes_stage_and_commit(self):
        address = next(iter(stage.DATABASE_TARGETS))
        plan = {'resource_changes': [resource(address)]}
        original = stage.review(plan, 'database', COMMIT)[0]
        modified = stage.review({'resource_changes': [resource(address, value=2)]}, 'database', COMMIT)[0]
        self.assertNotEqual(original, modified)
        self.assertNotEqual(original, stage.review(plan, 'app', COMMIT)[0])
        self.assertNotEqual(original, stage.review(plan, 'database', 'b' * 40)[0])

    def test_invalid_plan_fails_closed(self):
        with self.assertRaises(ValueError):
            stage.review({}, 'database', COMMIT)
        with self.assertRaises(ValueError):
            stage.review({'resource_changes': []}, 'production', COMMIT)
