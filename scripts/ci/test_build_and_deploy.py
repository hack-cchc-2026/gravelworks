"""Exercise deployment safety checks without cloud credentials or Docker."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name('build-and-deploy.sh')
SHA = 'a' * 40
DIGEST = 'sha256:' + 'b' * 64


class BuildAndDeployTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.log = self.root / 'commands.log'
        self.output = self.root / 'output'
        self.env = {
            **os.environ, 'PATH': f'{self.root}:{os.environ["PATH"]}',
            'PROJECT_ID': 'example-project', 'REGION': 'us-central1', 'GITHUB_SHA': SHA,
            'GITHUB_OUTPUT': str(self.output), 'RUNNER_TEMP': str(self.root),
            'DEPLOY_BRANCH': 'dev', 'DEPLOY_ENABLED': 'true', 'TEST_LOG': str(self.log), 'TEST_HEAD': SHA,
            'TEST_DIGEST': DIGEST, 'TEST_PYTHON': os.sys.executable,
        }
        self.fake('python3', '#!/bin/sh\nif [ "$1" = scripts/ci/verify-iap.py ]; then printf "iap-check\\n" >> "$TEST_LOG"; exit ${TEST_IAP_STATUS:-0}; fi\nexec "$TEST_PYTHON" "$@"\n')
        self.fake('gcloud', '#!/bin/sh\nprintf "gcloud %s\\n" "$*" >> "$TEST_LOG"\n')
        self.fake('git', '#!/bin/sh\nprintf "%s\\trefs/heads/dev\\n" "$TEST_HEAD"\n')
        self.fake('docker', '''#!/bin/sh
printf 'docker %s\\n' "$*" >> "$TEST_LOG"
while [ "$#" -gt 0 ]; do
  if [ "$1" = --metadata-file ]; then shift; printf '{"containerimage.digest":"%s"}' "$TEST_DIGEST" > "$1"; break; fi
  shift
done
''')

        (self.root / 'backend').mkdir()

    def fake(self, name, content):
        path = self.root / name
        path.write_text(content)
        path.chmod(0o755)

    def run_script(self):
        return subprocess.run(['bash', str(SCRIPT)], env=self.env, text=True, capture_output=True, cwd=self.root)

    def test_builds_and_deploys_immutable_digest(self):
        result = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('docker buildx build --platform linux/amd64', self.log.read_text())
        self.assertIn(f'--image=us-central1-docker.pkg.dev/example-project/gravelworks/app@{DIGEST}', self.log.read_text())
        self.assertIn(f'app@{DIGEST}', self.output.read_text())

    def test_build_only_does_not_deploy(self):
        self.env['DEPLOY_ENABLED'] = 'false'
        self.assertEqual(self.run_script().returncode, 0)
        self.assertNotIn('run services update', self.log.read_text())
        self.assertIn(f'app@{DIGEST}', self.output.read_text())

    def test_insecure_service_is_not_updated(self):
        self.env['TEST_IAP_STATUS'] = '1'
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertNotIn('run services update', self.log.read_text())

    def test_invalid_project_fails_before_calling_cloud_or_docker(self):
        self.env['PROJECT_ID'] = 'invalid;command'
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertFalse(self.log.exists())

    def test_old_commit_does_not_deploy(self):
        self.env['TEST_HEAD'] = 'c' * 40
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertNotIn('run services update', self.log.read_text())

    def test_invalid_digest_does_not_deploy(self):
        self.env['TEST_DIGEST'] = 'not-a-digest'
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertNotIn('run services update', self.log.read_text())


    def test_default_backend_is_the_placeholder(self):
        self.assertEqual(self.run_script().returncode, 0)
        self.assertIn('--build-arg BACKEND_SRC=backend', self.log.read_text())

    def test_external_backend_is_passed_to_the_build(self):
        (self.root / '.external' / 'takeoff' / 'backend').mkdir(parents=True)
        self.env['BACKEND_SRC'] = '.external/takeoff/backend'
        result = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('--build-arg BACKEND_SRC=.external/takeoff/backend', self.log.read_text())

    def test_unknown_backend_source_fails_before_calling_cloud_or_docker(self):
        self.env['BACKEND_SRC'] = '../elsewhere'
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertFalse(self.log.exists())

    def test_missing_external_backend_fails_before_calling_cloud_or_docker(self):
        self.env['BACKEND_SRC'] = '.external/takeoff/backend'
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertFalse(self.log.exists())


if __name__ == '__main__':
    unittest.main()
