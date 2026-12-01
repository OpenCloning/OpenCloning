from fastapi.testclient import TestClient
from pydna.dseqrecord import Dseqrecord
import unittest
import json
import pytest
from importlib import reload
import respx
import httpx2
from fastapi import HTTPException
import os

from opencloning.dna_functions import (
    format_sequence_genbank,
    read_dsrecord_from_json,
    annotate_with_plannotate,
)
import opencloning.app_settings as app_settings
import opencloning.http_client as http_client
import opencloning.endpoints.annotation as annotation_endpoints
import opencloning.main as _main
from opencloning_linkml.datamodel import TextFileSequence
from pydna.dseq import Dseq

test_files = os.path.join(os.path.dirname(__file__), 'test_files')

client = TestClient(_main.app)

dummy_url = 'http://dummy/url'

# Response of the pLannotate 2 API (manulera/plannotate-api-v2): the annotated GenBank file, as text.
# NOTE: made from the pLannotate 1 response in mock_response_success.json (same sequence and hits), in the
# format of pLannotate 2 (Construct.to_genbank in mmcguffi/pLannotate#86 and #87): version in the COMMENT,
# /annotator, the description in /note and /db_xref. To be replaced by a response recorded from the image.
with open(os.path.join(test_files, 'planottate', 'mock_response_v2.gb')) as f:
    mock_response_v2 = f.read()


class PlannotateTest(unittest.TestCase):
    def setUp(self):
        # Has to be imported here to get the right environment variable
        pytest.MonkeyPatch().setenv('PLANNOTATE_URL', dummy_url)

        reload(app_settings)
        reload(http_client)
        reload(annotation_endpoints)
        reload(_main)
        self.client = TestClient(_main.app)

    def tearDown(self):
        pytest.MonkeyPatch().setenv('PLANNOTATE_URL', '')
        reload(app_settings)
        reload(http_client)
        reload(annotation_endpoints)
        reload(_main)

    plannotate_input = 'AAAAttgagatcctttttttctgcgcgtaatctgctgcttgcaaacaaaaaaaccaccgctaccagcggtggtttgtttgccggatcaagagctaccaactctttttccgaaggtaactggcttcagcagagcgcagataccaaatactgttcttctagtgtagccgtagttaggccaccacttcaagaactctgtagcaccgcctacatacctcgctctgctaatcctgttaccagtggctgctgccagtggcgataagtcgtgtcttaccgggttggactcaagacgatagttaccggataaggcgcagcggtcgggctgaacggggggttcgtgcacacagcccagcttggagcgaacgacctacaccgaactgagatacctacagcgtgagctatgagaaagcgccacgcttcccgaagggagaaaggcggacaggtatccggtaagcggcagggtcggaacaggagagcgcacgagggagcttccagggggaaacgcctggtatctttatagtcctgtcgggtttcgccacctctgacttgagcgtcgatttttgtgatgctcgtcaggggggcggagcctatggaaaAAAA'

    @respx.mock
    def test_plannotate(self):
        seq = Dseqrecord(self.plannotate_input)
        seq.name = 'my_plasmid'
        seq.add_feature(0, 4, type_='misc_feature', label='old_feature')
        seq.annotations['comment'] = 'My comment'
        seq = format_sequence_genbank(seq)
        seq.id = 7
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)

        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 200)
        annotated = TextFileSequence.model_validate(response.json())
        # Same sequence, with the features of pLannotate instead of its own
        self.assertEqual(annotated.id, 7)
        annotated_seqr = read_dsrecord_from_json(annotated)
        self.assertEqual(annotated_seqr.name, 'my_plasmid')
        self.assertEqual(str(annotated_seqr.seq), str(read_dsrecord_from_json(seq).seq))
        feature_names = [f.qualifiers['label'][0] for f in annotated_seqr.features]
        self.assertEqual(sorted(feature_names), ['RNAI', 'ori'])
        # The comment of pLannotate (with its version) is added to the one of the sequence
        self.assertEqual(annotated_seqr.annotations['comment'], 'My comment\nAnnotated with pLannotate v2.0.0')

    @respx.mock
    def test_plannotate_keep_features(self):
        seq = Dseqrecord(self.plannotate_input)
        seq.add_feature(0, 4, type_='misc_feature', label='old_feature')
        seq = format_sequence_genbank(seq, 'my_plasmid')
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)

        def labels(text_file_sequence):
            return [f.qualifiers['label'][0] for f in read_dsrecord_from_json(text_file_sequence).features]

        response = self.client.post('/annotate/plannotate', json=seq.model_dump(), params={'keep_features': True})
        self.assertEqual(response.status_code, 200)
        annotated = TextFileSequence.model_validate(response.json())
        # The existing features are kept, and those of pLannotate are added after them
        self.assertEqual(labels(annotated), ['old_feature', 'ori', 'RNAI'])

        # Annotating again does not duplicate the features found before, nor the comment
        response = self.client.post(
            '/annotate/plannotate', json=annotated.model_dump(), params={'keep_features': True}
        )
        self.assertEqual(response.status_code, 200)
        annotated_again = TextFileSequence.model_validate(response.json())
        self.assertEqual(labels(annotated_again), ['old_feature', 'ori', 'RNAI'])
        comment = read_dsrecord_from_json(annotated_again).annotations['comment']
        self.assertEqual(comment.count('Annotated with pLannotate'), 1)

        # Without keep_features, they are replaced
        response = self.client.post('/annotate/plannotate', json=annotated.model_dump())
        self.assertEqual(labels(TextFileSequence.model_validate(response.json())), ['ori', 'RNAI'])

    @respx.mock
    def test_plannotate_keep_features_same_type_and_location(self):
        # A feature of pLannotate with the same type and location as an existing one is skipped, even if
        # their qualifiers differ. With the same location but a different type, it is added.
        seq = Dseqrecord(self.plannotate_input)
        seq.add_feature(4, 593, type_='rep_origin', label='my_ori')
        seq.add_feature(43, 148, strand=-1, type_='misc_RNA', label='my_rnai')
        seq = format_sequence_genbank(seq, 'my_plasmid')
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump(), params={'keep_features': True})
        self.assertEqual(response.status_code, 200)
        annotated_seqr = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        self.assertEqual([f.qualifiers['label'][0] for f in annotated_seqr.features], ['my_ori', 'my_rnai', 'RNAI'])

    @respx.mock
    def test_plannotate_keeps_overhangs(self):
        seq = Dseqrecord(Dseq.from_full_sequence_and_overhangs(self.plannotate_input, 2, -3))
        seq = format_sequence_genbank(seq, 'with_overhangs')
        self.assertEqual((seq.overhang_crick_3prime, seq.overhang_watson_3prime), (2, -3))
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)

        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 200)
        annotated = TextFileSequence.model_validate(response.json())
        self.assertEqual((annotated.overhang_crick_3prime, annotated.overhang_watson_3prime), (2, -3))
        self.assertEqual(len(read_dsrecord_from_json(annotated).features), 2)

    @respx.mock
    def test_plannotate_different_sequence(self):
        seq = format_sequence_genbank(Dseqrecord('ACGT' * 20))
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 500)
        self.assertIn('pLannotate returned a different sequence', response.json()['detail'])

    @respx.mock
    def test_plannotate_v2_qualifiers(self):
        # pLannotate 2 marks its features with /annotator, has the description in /note and the ids in /db_xref
        seq = format_sequence_genbank(Dseqrecord(self.plannotate_input))
        respx.post(f'{dummy_url}/annotate').respond(200, text=mock_response_v2)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 200)
        annotated_seqr = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        rnai = next(f for f in annotated_seqr.features if f.qualifiers['label'] == ['RNAI'])
        self.assertEqual(rnai.qualifiers['annotator'], ['pLannotate'])
        self.assertEqual(rnai.qualifiers['db_xref'], ['RFAM:RF00106'])
        self.assertEqual(rnai.qualifiers['note'], ['RNAI'])
        self.assertEqual(annotated_seqr.annotations['comment'], 'Annotated with pLannotate v2.0.0')

    @respx.mock
    def test_plannotate_old_server(self):
        # pLannotate 1 (manulera/plannotate-api) returns json: tell the user to update the server
        mock_response_v1 = json.load(open(f'{test_files}/planottate/mock_response_success.json'))
        respx.post(f'{dummy_url}/annotate').respond(200, json=mock_response_v1)
        seq = format_sequence_genbank(Dseqrecord(self.plannotate_input))
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 502)
        self.assertEqual(
            response.json()['detail'],
            'The pLannotate server runs version 1.2.2, but OpenCloning needs 2.0 or newer. '
            'Update it to manulera/plannotate-api-v2.',
        )

    @respx.mock
    def test_plannotate_down(self):
        respx.post(f'{dummy_url}/annotate').mock(side_effect=httpx2.ConnectError('Connection error'))
        seq = Dseqrecord('aaa')
        seq = format_sequence_genbank(seq)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 503)
        self.assertIn('Cannot connect to', response.json()['detail'])

    @respx.mock
    def test_plannotate_timeout(self):
        respx.post(f'{dummy_url}/annotate').mock(side_effect=httpx2.TimeoutException('Timeout error'))
        seq = Dseqrecord('aaa')
        seq = format_sequence_genbank(seq)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 504)
        self.assertIn('took too long to respond', response.json()['detail'])


class PlannotateAsyncTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # Has to be imported here to get the right environment variable
        pytest.MonkeyPatch().setenv('PLANNOTATE_URL', dummy_url)

        reload(app_settings)
        reload(http_client)
        reload(annotation_endpoints)
        reload(_main)
        self.client = TestClient(_main.app)

    def tearDown(self):
        pytest.MonkeyPatch().setenv('PLANNOTATE_URL', '')
        reload(app_settings)
        reload(http_client)
        reload(annotation_endpoints)
        reload(_main)

    @respx.mock
    async def test_plannotate_other_error(self):
        # This is tested here because it's impossible to send a malformed request from the backend
        respx.post(f'{dummy_url}/annotate').respond(400, json={'error': 'bad request'})

        with pytest.raises(HTTPException) as e:
            await annotate_with_plannotate('hello', 'hello.blah', f'{dummy_url}/annotate')
        self.assertEqual(e.value.status_code, 400)


class AnnotationTest(unittest.TestCase):

    attB1 = 'ACAACTTTGTACAAAAAAGCAGAAG'
    attB2 = 'ACAACTTTGTACAAGAAAGCTGGGC'
    greedy_attP1 = 'CAAATAATGATTTTATTTTGACTGATAGTGACCTGTTCGTTGCAACAAATTGATAAGCAATGCTTTTTTATAATGCCAACTTTGTACAAAAAAGCTGAACGAGAAACGTAAAATGATATAAATATCAATATATTAAATTAGATTTTGCATAAAAAACAGACTACATAATACTGTAAAACACAACATATCCAGTCA'

    def test_get_gateway_sites(self):
        seq = Dseqrecord('aaa' + self.attB1 + 'ccc' + self.attB2 + 'ccc' + self.greedy_attP1)
        response = client.post('/annotation/get_gateway_sites', json=format_sequence_genbank(seq).model_dump())
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn('attB1', payload)
        self.assertIn('attB2', payload)
        self.assertNotIn('attP1', payload)

        response = client.post(
            '/annotation/get_gateway_sites',
            json=format_sequence_genbank(seq).model_dump(),
            params={'greedy': True},
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn('attB1', payload)
        self.assertIn('attB2', payload)
        self.assertIn('attP1', payload)
