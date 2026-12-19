import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).with_name('verify-iap.py')
spec = importlib.util.spec_from_file_location('iap_guard', path)
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class IapGuardTest(unittest.TestCase):
    def test_accepts_iap_and_nonpublic_invokers(self):
        guard.verify({'iapEnabled': True}, {'bindings': [{'members': ['user:example@example.com']}]}, {'bindings': []}, {})

    def test_rejects_missing_iap(self):
        with self.assertRaises(ValueError):
            guard.verify({}, {'bindings': []}, {'bindings': []}, {})

    def test_rejects_disabled_invoker_check(self):
        with self.assertRaises(ValueError):
            guard.verify({'iapEnabled': True, 'invokerIamDisabled': True}, {'bindings': []}, {'bindings': []}, {})

    def test_rejects_public_iam(self):
        for member in ('allUsers', 'allAuthenticatedUsers'):
            with self.subTest(member=member), self.assertRaises(ValueError):
                guard.verify({'iapEnabled': True}, {'bindings': [{'members': [member]}]}, {'bindings': []}, {})

    def test_rejects_public_project_and_unchecked_ancestor(self):
        with self.assertRaises(ValueError):
            guard.verify({'iapEnabled': True}, {'bindings': []}, {'bindings': [{'members': ['allUsers']}]}, {})
        with self.assertRaises(ValueError):
            guard.verify({'iapEnabled': True}, {'bindings': []}, {'bindings': []}, {'parent': 'organizations/123'})


if __name__ == '__main__':
    unittest.main()
