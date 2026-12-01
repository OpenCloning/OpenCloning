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
    add_plannotate_db_xrefs,
)
from Bio.SeqFeature import SeqFeature, SimpleLocation
import opencloning.app_settings as app_settings
import opencloning.http_client as http_client
import opencloning.endpoints.annotation as annotation_endpoints
import opencloning.main as _main
from opencloning_linkml.datamodel import TextFileSequence
from pydna.dseq import Dseq

test_files = os.path.join(os.path.dirname(__file__), 'test_files')

client = TestClient(_main.app)

dummy_url = 'http://dummy/url'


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
        seq = format_sequence_genbank(seq)
        seq.id = 7
        mock_response_success = json.load(open(f'{test_files}/planottate/mock_response_success.json'))
        respx.post(f'{dummy_url}/annotate').respond(200, json=mock_response_success)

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
        self.assertIn('Annotated with pLannotate v1.2.2', annotated_seqr.annotations['comment'])

    @respx.mock
    def test_plannotate_keeps_overhangs(self):
        seq = Dseqrecord(Dseq.from_full_sequence_and_overhangs(self.plannotate_input, 2, -3))
        seq = format_sequence_genbank(seq, 'with_overhangs')
        self.assertEqual((seq.overhang_crick_3prime, seq.overhang_watson_3prime), (2, -3))
        mock_response_success = json.load(open(f'{test_files}/planottate/mock_response_success.json'))
        respx.post(f'{dummy_url}/annotate').respond(200, json=mock_response_success)

        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 200)
        annotated = TextFileSequence.model_validate(response.json())
        self.assertEqual((annotated.overhang_crick_3prime, annotated.overhang_watson_3prime), (2, -3))
        self.assertEqual(len(read_dsrecord_from_json(annotated).features), 2)

    @respx.mock
    def test_plannotate_different_sequence(self):
        seq = format_sequence_genbank(Dseqrecord('ACGT' * 20))
        mock_response_success = json.load(open(f'{test_files}/planottate/mock_response_success.json'))
        respx.post(f'{dummy_url}/annotate').respond(200, json=mock_response_success)
        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 500)
        self.assertIn('pLannotate returned a different sequence', response.json()['detail'])

    @respx.mock
    def test_plannotate_db_xrefs(self):
        # Real pLannotate 1.2.2 output for pFA6a-kanMX6: a swissprot hit (MRL1) and an Rfam hit (RNAI),
        # whose ids are not in the GenBank file, and snapgene hits, which have no public ids
        with open(f'{test_files}/planottate/pfa6a_kanmx6_input.gb') as f:
            seq = TextFileSequence(
                id=3,
                file_content=f.read(),
                sequence_file_format='genbank',
                overhang_crick_3prime=0,
                overhang_watson_3prime=0,
            )
        mock_response = json.load(open(f'{test_files}/planottate/mock_response_pfa6a_kanmx6.json'))
        respx.post(f'{dummy_url}/annotate').respond(200, json=mock_response)

        response = self.client.post('/annotate/plannotate', json=seq.model_dump())
        self.assertEqual(response.status_code, 200)
        annotated_seqr = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        db_xrefs = {f.qualifiers['label'][0]: f.qualifiers.get('db_xref', []) for f in annotated_seqr.features}
        self.assertEqual(db_xrefs['MRL1 (fragment)'], ['UniProtKB/Swiss-Prot:Q75BD5'])
        self.assertEqual(db_xrefs['RNAI'], ['RFAM:RF00106'])
        self.assertEqual(db_xrefs['KanR'], [])
        self.assertEqual(sum(len(x) for x in db_xrefs.values()), 2)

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


class PlannotateDbXrefsTest(unittest.TestCase):
    def setUp(self):
        from Bio.SeqFeature import CompoundLocation

        self.seqr = Dseqrecord('ACGTACGTAC', circular=True)
        # A swissprot hit on the minus strand that spans the origin
        location = CompoundLocation([SimpleLocation(8, 10, -1), SimpleLocation(0, 2, -1)])
        self.seqr.features = [
            SeqFeature(location, type='CDS', qualifiers={'label': ['X (fragment)'], 'database': ['swissprot']}),
            SeqFeature(SimpleLocation(2, 5, 1), type='ncRNA', qualifiers={'label': ['Y'], 'database': ['Rfam']}),
        ]
        self.swissprot_hit = {
            'sseqid': 'P12345',
            'start_location': 8,
            'end_location': 2,
            'strand': -1,
            'database': 'swissprot',
            'Feature': 'X',
            'Description': '',
        }
        self.rfam_hit = {
            'sseqid': '1',
            'start_location': 2,
            'end_location': 5,
            'strand': 1,
            'database': 'Rfam',
            'Feature': 'Y',
            'Description': 'Accession: RF00106 - RNAI',
        }

    def db_xrefs(self):
        return [f.qualifiers.get('db_xref', []) for f in self.seqr.features]

    def test_add_db_xrefs(self):
        add_plannotate_db_xrefs(self.seqr, [self.swissprot_hit, self.rfam_hit])
        self.assertEqual(self.db_xrefs(), [['UniProtKB/Swiss-Prot:P12345'], ['RFAM:RF00106']])
        # Adding them again does not duplicate them
        add_plannotate_db_xrefs(self.seqr, [self.swissprot_hit, self.rfam_hit])
        self.assertEqual(self.db_xrefs(), [['UniProtKB/Swiss-Prot:P12345'], ['RFAM:RF00106']])

    def test_no_matching_feature(self):
        for change in [{'strand': 1}, {'start_location': 7}, {'database': 'snapgene'}, {'Feature': 'Z'}]:
            add_plannotate_db_xrefs(self.seqr, [{**self.swissprot_hit, **change}])
        # Rfam hit without an accession in the description
        add_plannotate_db_xrefs(self.seqr, [{**self.rfam_hit, 'Description': 'RNAI'}])
        self.assertEqual(self.db_xrefs(), [[], []])
