import io
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import opencloning.main as _main
from opencloning.endpoints import local_import

test_files = os.path.join(os.path.dirname(__file__), 'test_files')
# Local import only accepts loopback hosts, so the client must not use the default "testserver" host.
client = TestClient(_main.app, base_url='http://localhost')


class LocalImportTest(unittest.TestCase):
    def setUp(self):
        self.enabled = patch.object(local_import.settings, 'ENABLE_LOCAL_IMPORT', True)
        self.enabled.start()
        with local_import._LOCK:
            local_import._JOBS.clear()

    def tearDown(self):
        with local_import._LOCK:
            local_import._JOBS.clear()
        self.enabled.stop()

    def _upload(self, filename, data=None, headers=None, **form):
        if data is None:
            with open(os.path.join(test_files, filename), 'rb') as handle:
                data = handle.read()
        return client.post(
            '/local_import/import',
            files={'file': (filename, io.BytesIO(data), 'application/octet-stream')},
            data=form,
            headers=headers,
        )

    def test_disabled_by_default(self):
        with patch.object(local_import.settings, 'ENABLE_LOCAL_IMPORT', False):
            self.assertEqual(client.get('/local_import/ping').status_code, 404)
            self.assertEqual(client.get('/local_import/inbox').status_code, 404)
            response = self._upload('ase1.gb')
            self.assertEqual(response.status_code, 404)

    def test_ping_when_enabled(self):
        response = client.get('/local_import/ping')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {'ok': True, 'service': 'opencloning-local', 'local_import': True},
        )

    def test_import_genbank_inbox_job_and_ack(self):
        response = self._upload('ase1.gb', source_name='LocalAse1', metadata='from-test')
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertTrue(payload['ok'])
        self.assertEqual(payload['source_name'], 'LocalAse1')
        self.assertEqual(payload['sequences'], 1)
        self.assertTrue(payload['url'].startswith('http://localhost/?local_import='))
        token = payload['token']

        inbox = client.get('/local_import/inbox').json()
        self.assertEqual(inbox['count'], 1)
        self.assertEqual(inbox['jobs'][0]['token'], token)
        self.assertEqual(inbox['jobs'][0]['source_name'], 'LocalAse1')

        job_response = client.get(f'/local_import/job/{token}.json')
        self.assertEqual(job_response.status_code, 200)
        strategy = job_response.json()
        self.assertEqual(len(strategy['sequences']), 1)
        self.assertEqual(len(strategy['sources']), 1)
        self.assertEqual(strategy['sequences'][0]['id'], 1)
        self.assertEqual(strategy['sources'][0]['id'], 1)
        self.assertIn('LocalAse1', strategy['sequences'][0]['file_content'])
        self.assertIn('LOCUS', strategy['sequences'][0]['file_content'])

        # GET is read-only; the client must acknowledge after applying the strategy.
        self.assertEqual(client.get('/local_import/inbox').json()['count'], 1)
        self.assertEqual(client.post(f'/local_import/ack/{token}').status_code, 200)
        self.assertEqual(client.get('/local_import/inbox').json()['count'], 0)

    def test_import_multi_fasta_assigns_unique_ids(self):
        response = self._upload('dummy_multi_fasta.fasta')
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload['sequences'], 2)
        strategy = client.get(f"/local_import/job/{payload['token']}.json").json()
        self.assertEqual([s['id'] for s in strategy['sequences']], [1, 2])
        self.assertEqual([s['id'] for s in strategy['sources']], [1, 2])

    def test_circularize_override(self):
        response = self._upload('dummy_EcoRI.fasta', circularize='true')
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['circular'], [True])

    def test_multi_record_keeps_topology_per_record(self):
        def record(name, seq, topology):
            header = (
                'LOCUS       '
                + name.ljust(16)
                + str(len(seq)).rjust(12)
                + ' bp '
                + '   DNA'.ljust(7)
                + '    '
                + topology.ljust(8)
                + ' SYN 01-JAN-2026\n'
            )
            return (
                header
                + 'DEFINITION  test.\nACCESSION   '
                + name
                + '\nVERSION     '
                + name
                + '\nFEATURES             Location/Qualifiers\nORIGIN\n'
                + f'        1 {seq}\n//\n'
            )

        data = (record('circ1', 'atgcgtacgtac', 'circular') + record('lin2', 'gggttt', 'linear')).encode()
        response = self._upload('multi_topology.gb', data)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload['sequences'], 2)
        self.assertEqual(payload['lengths'], [12, 6])
        self.assertEqual(payload['circular'], [True, False])
        strategy = client.get(f"/local_import/job/{payload['token']}.json").json()
        self.assertIn('circular', strategy['sequences'][0]['file_content'])
        self.assertIn('linear', strategy['sequences'][1]['file_content'])

    def test_rejects_non_local_origins(self):
        evil_headers = {'Origin': 'https://example.com'}
        response = self._upload('ase1.gb', headers=evil_headers)
        self.assertEqual(response.status_code, 403)

        response = self._upload('ase1.gb', headers={'Origin': 'http://localhost:5173'})
        self.assertEqual(response.status_code, 200, response.text)
        token = response.json()['token']

        self.assertEqual(client.post(f'/local_import/ack/{token}', headers=evil_headers).status_code, 403)
        self.assertEqual(client.get('/local_import/inbox').json()['count'], 1)
        self.assertEqual(
            client.post(f'/local_import/ack/{token}', headers={'Origin': 'http://127.0.0.1:3000'}).status_code, 200
        )
        self.assertEqual(client.get('/local_import/inbox').json()['count'], 0)

    def test_rejects_non_local_hosts(self):
        # DNS rebinding protection: a non-loopback Host is rejected even without
        # an Origin header, before the upload is parsed or any job state changes.
        for host in ('evil.example:8000', '[::1', ''):
            response = self._upload('ase1.gb', headers={'Host': host})
            self.assertEqual(response.status_code, 403, host)
        self.assertEqual(client.get('/local_import/inbox', headers={'Host': 'evil.example:8000'}).status_code, 403)

        # A loopback Host without an Origin header (local scripts, bridge) is allowed.
        response = self._upload('ase1.gb', headers={'Host': '127.0.0.1:8000'})
        self.assertEqual(response.status_code, 200, response.text)
        token = response.json()['token']
        self.assertEqual(
            client.get(f'/local_import/job/{token}.json', headers={'Host': 'localhost:8000'}).status_code, 200
        )

    def test_frontend_base_url_override(self):
        # Separate frontend/backend deployments get links to the frontend, not to the API.
        with patch.object(local_import.settings, 'LOCAL_IMPORT_FRONTEND_URL', 'http://localhost:3000'):
            response = self._upload('ase1.gb')
            self.assertEqual(response.status_code, 200, response.text)
            token = response.json()['token']
            expected_url = f'http://localhost:3000/?local_import={token}'
            self.assertEqual(response.json()['url'], expected_url)
            self.assertEqual(client.get('/local_import/inbox').json()['jobs'][0]['url'], expected_url)

    def test_invalid_inputs(self):
        response = self._upload('bad.txt', b'not a sequence')
        self.assertEqual(response.status_code, 422)
        response = self._upload('empty.gb', b'')
        self.assertEqual(response.status_code, 422)
        response = self._upload('ase1.gb', data=b'LOCUS x', source_name='bad name with spaces')
        # Spaces in source_name are sanitized by the local import API.
        self.assertEqual(response.status_code, 422)
        response = client.get('/local_import/job/does-not-exist.json')
        self.assertEqual(response.status_code, 404)


if __name__ == '__main__':
    unittest.main()
