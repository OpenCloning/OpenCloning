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
import re
from Bio.Seq import reverse_complement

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


def parse_primer_bind_features(genbank_text: str) -> set[tuple[str, int, int, int]]:
    """(label, start, end, strand) of the primer_bind features of a genbank file, with 0-based coordinates."""
    features = re.findall(r'^     primer_bind\s+(\S+)\n((?:^(?!\s{5}\S).*\n)*)', genbank_text, re.M)
    out = set()
    for location, body in features:
        body = ' '.join(line.strip() for line in body.split('\n'))
        label = re.search(r'/label="([^"]*)"', body).group(1).strip()
        match = re.match(r'(complement\()?(\d+)\.\.(\d+)', location)
        out.add((label, int(match.group(2)) - 1, int(match.group(3)), -1 if match.group(1) else 1))
    return out


def mutate_base(sequence: str, index: int) -> str:
    """The same sequence with the base at `index` replaced by a different one."""
    return sequence[:index] + ('A' if sequence[index] != 'A' else 'C') + sequence[index + 1 :]


class PrimerBindingSitesFixture:
    """Shared data and helpers for the primer binding site tests. Holds no tests itself."""

    data_dir = os.path.join(test_files, 'primer_binding_sites')

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(cls.data_dir, 'pGreen_0029_GFP_nonSTOP.gb')) as f:
            cls.template_genbank = f.read()
        with open(os.path.join(cls.data_dir, 'pGreen_0029_GFP_nonSTOP_reference_primers.gb')) as f:
            cls.reference_sites = parse_primer_bind_features(f.read())
        with open(os.path.join(cls.data_dir, 'primers.tsv')) as f:
            cls.all_primers = [
                {'id': i, 'name': line.split('\t')[0].strip(), 'sequence': line.split('\t')[1].strip()}
                for i, line in enumerate(f.read().splitlines()[1:], start=2)
                if line.strip()
            ]

    def template_sequence(self, id=1):
        return TextFileSequence(
            id=id,
            file_content=self.template_genbank,
            sequence_file_format='genbank',
            overhang_crick_3prime=0,
            overhang_watson_3prime=0,
        ).model_dump()

    def annotate(self, primers, sequence=None, settings=None, **params):
        body = {
            'sequence': self.template_sequence() if sequence is None else sequence,
            'primers': primers,
        }
        if settings is not None:
            body['settings'] = settings
        return client.post('/annotate/primer_binding_sites', json=body, params=params)

    def template_dseqrecord(self):
        return read_dsrecord_from_json(TextFileSequence(**self.template_sequence()))

    def named(self, name):
        return [p for p in self.all_primers if p['name'].strip() == name]

    def found_sites(self, response):
        return parse_primer_bind_features(response.json()['file_content'])

    def sites(self, response):
        """The primer_bind features added by the mapping, as dicts of their location and properties."""
        self.assertEqual(response.status_code, 200)
        seqr = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        out = list()
        for feature in seqr.features:
            if feature.qualifiers.get('annotator') != ['OpenCloning primer mapping']:
                continue
            site = {
                'name': feature.qualifiers['label'][0],
                'start': int(feature.location.start),
                'end': int(feature.location.end),
                'strand': feature.location.strand,
                'mismatches': int(feature.qualifiers['mismatches'][0]),
            }
            # tm is left out where it cannot be computed
            for key in ('tm', 'primer_tm', 'gc_content'):
                if key in feature.qualifiers:
                    site[key] = float(feature.qualifiers[key][0])
            out.append(site)
        return out

    def bound_entries(self, primers, **params):
        return self.sites(self.annotate(primers, **params))

    def sites_by_name(self, response):
        return {site['name']: site for site in self.sites(response)}


class PrimerBindingSitesTest(PrimerBindingSitesFixture, unittest.TestCase):
    """Annotation of the binding sites of a set of primers.

    The reference file is not reproduced coordinate for coordinate, because the program that
    produced it records which 5' part of each primer is a designed tail and does not count it
    towards the footprint. Here it is only asserted that every site of the reference is found,
    possibly over a longer footprint.
    """

    def test_all_reference_sites_are_found(self):
        response = self.annotate(self.all_primers, minimal_annealing=14)
        self.assertEqual(response.status_code, 200)

        found = self.found_sites(response)
        # Every site of the reference is found, either with the same coordinates or with a
        # longer footprint (the reference does not extend into 5' tails that also match)
        for label, start, end, strand in self.reference_sites:
            overlapping = [
                site
                for site in found
                if site[0] == label and site[3] == strand and site[1] <= start and site[2] >= end
            ]
            self.assertEqual(len(overlapping), 1, f'reference site {label} {start}..{end} not found')
        # 42 primers, of which 27 bind (2 of them in 2 places)
        self.assertEqual(len(found), 29)

    def test_returns_the_same_sequence(self):
        response = self.annotate(self.named('M13R'), minimal_annealing=14)
        payload = response.json()
        self.assertEqual(payload['id'], 1)
        output = read_dsrecord_from_json(TextFileSequence.model_validate(payload))
        template = self.template_dseqrecord()
        self.assertEqual(str(output.seq), str(template.seq))
        self.assertEqual(output.name, template.name)
        self.assertEqual(output.circular, template.circular)

    def test_feature_qualifiers(self):
        # The feature is marked like those of pLannotate, the properties of the site have a qualifier
        # each, and the whole sequence of the primer goes in the note, which the sequence editor uses to
        # show the bases that do not anneal. Nothing refers to the primer by id, since ids change (e.g.
        # when strategies are merged)
        (primer,) = self.named('GFPsense_F')
        response = self.annotate([primer], minimal_annealing=14)
        seqr = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        (feature,) = [f for f in seqr.features if f.type == 'primer_bind']
        self.assertEqual(
            set(feature.qualifiers.keys()),
            {'label', 'note', 'annotator', 'mismatches', 'tm', 'primer_tm', 'gc_content'},
        )
        self.assertEqual(feature.qualifiers['label'], ['GFPsense_F'])
        self.assertEqual(feature.qualifiers['note'], [f'sequence: {primer["sequence"]}'])
        self.assertEqual(feature.qualifiers['annotator'], ['OpenCloning primer mapping'])
        self.assertEqual(feature.qualifiers['mismatches'], ['0'])
        for key in ('tm', 'primer_tm', 'gc_content'):
            self.assertRegex(feature.qualifiers[key][0], r'^\d+\.\d$')

    def test_existing_features_are_kept(self):
        template = self.template_dseqrecord()
        self.assertGreater(len(template.features), 0)
        response = self.annotate(self.named('M13R'), minimal_annealing=14)
        output = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        self.assertEqual(len(output.features), len(template.features) + 1)

    def test_a_new_mapping_replaces_the_previous_one(self):
        # Mapping again (e.g. with other parameters or primers) does not pile up features
        first = self.annotate(self.all_primers, minimal_annealing=14).json()
        second = self.annotate(self.named('M13R'), sequence=first, minimal_annealing=14)
        self.assertEqual(self.found_sites(second), {('M13R', 503, 519, 1)})
        output = read_dsrecord_from_json(TextFileSequence.model_validate(second.json()))
        self.assertEqual(len(output.features), len(self.template_dseqrecord().features) + 1)

    def test_primer_bind_features_not_added_by_the_mapping_are_kept(self):
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT')
        template.add_feature(0, 5, type_='primer_bind', label='manual')
        response = self.annotate(
            [{'id': 2, 'name': 'internal', 'sequence': 'GTAAAAACGTTTTTG'}],
            sequence=format_sequence_genbank(template).model_dump(),
            minimal_annealing=15,
        )
        self.assertEqual(self.found_sites(response), {('manual', 0, 5, 1), ('internal', 3, 18, 1)})

    def test_plannotate_features_are_kept(self):
        # Both mark their features with /annotator, so a mapping must only replace its own
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT')
        template.add_feature(0, 5, type_='misc_feature', label='hit', annotator='pLannotate')
        response = self.annotate(
            [{'id': 2, 'name': 'internal', 'sequence': 'GTAAAAACGTTTTTG'}],
            sequence=format_sequence_genbank(template).model_dump(),
            minimal_annealing=15,
        )
        output = read_dsrecord_from_json(TextFileSequence.model_validate(response.json()))
        self.assertIn(['pLannotate'], [f.qualifiers.get('annotator') for f in output.features])

    def test_primer_binding_twice(self):
        # pAF binds in two places, because the region is duplicated in the plasmid
        found = self.found_sites(self.annotate(self.named('pAF'), minimal_annealing=14))
        self.assertEqual(len(found), 2)
        self.assertEqual({site[3] for site in found}, {1})

    def test_primer_with_5prime_tail_is_partially_annotated(self):
        # GFPsense_F is 30 bp, but its 5' XhoI site does not anneal
        (primer,) = self.named('GFPsense_F')
        ((_, start, end, strand),) = self.found_sites(self.annotate([primer], minimal_annealing=14))
        self.assertEqual((start, end, strand), (1442, 1466, 1))
        self.assertLess(end - start, len(primer['sequence']))

    def test_primer_that_does_not_bind(self):
        response = self.annotate(self.named('XVE_F'), minimal_annealing=14)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.found_sites(response), set())

    def test_minimal_annealing_too_high_loses_short_primers(self):
        # M13R is only 16 bp long
        self.assertEqual(len(self.found_sites(self.annotate(self.named('M13R'), minimal_annealing=16))), 1)
        self.assertEqual(len(self.found_sites(self.annotate(self.named('M13R'), minimal_annealing=17))), 0)

    def test_allowed_mismatches(self):
        # gfp-genomF matches perfectly over its 20 bases at 1529..1549. With a mismatch in
        # the middle only 10 bases are left 3' of it, too few to prime on their own
        (primer,) = self.named('gfp-genomF')
        mutated = [{**primer, 'sequence': mutate_base(primer['sequence'], 10)}]
        self.assertEqual(self.bound_entries(mutated, minimal_annealing=14), [])

        # With a budget the whole footprint is annotated, and the reported number of
        # mismatches is the real one in it, not the budget
        for allowed in (1, 2, 3):
            (entry,) = self.bound_entries(mutated, minimal_annealing=14, allowed_mismatches=allowed)
            self.assertEqual((entry['start'], entry['end']), (1529, 1549))
            self.assertEqual(entry['mismatches'], 1)
            self.assertEqual(entry['strand'], 1)

    def test_5prime_tail_does_not_consume_the_mismatch_budget(self):
        # A primer with a 5' adapter must be annotated over the part that anneals, whatever
        # the budget. Spending it on the adapter bases that match by chance would stretch
        # the footprint into it and report mismatches that are not in the annealing region
        (primer,) = self.named('gfp-genomF')
        tailed = [{**primer, 'sequence': 'GCGCGGATCCTT' + primer['sequence']}]
        for allowed in (0, 1, 2, 3):
            (entry,) = self.bound_entries(tailed, minimal_annealing=14, allowed_mismatches=allowed)
            self.assertEqual((entry['start'], entry['end']), (1529, 1549))
            self.assertEqual(entry['mismatches'], 0)

    def test_a_mismatch_under_a_5prime_tail_is_still_the_one_reported(self):
        # The budget goes to the mismatch that is in the annealing region, not to the tail
        (primer,) = self.named('gfp-genomF')
        tailed = [{**primer, 'sequence': 'GCGCGGATCCTT' + mutate_base(primer['sequence'], 10)}]
        for allowed in (1, 2, 3):
            (entry,) = self.bound_entries(tailed, minimal_annealing=14, allowed_mismatches=allowed)
            self.assertEqual((entry['start'], entry['end']), (1529, 1549))
            self.assertEqual(entry['mismatches'], 1)

    def test_a_footprint_is_not_padded_with_mismatches_to_reach_the_minimal_annealing(self):
        # NPTIIR anneals over 13 bases at 3753 and its 14th base does not pair. Counting
        # that base towards the annealing length would turn it into a 14 bp site that only
        # exists because a mismatch was allowed
        for allowed in (0, 1, 2, 3):
            self.assertEqual(
                self.found_sites(
                    self.annotate(self.named('NPTIIR'), minimal_annealing=13, allowed_mismatches=allowed)
                ),
                {('NPTIIR', 3753, 3766, -1)},
            )
            self.assertEqual(
                self.found_sites(
                    self.annotate(self.named('NPTIIR'), minimal_annealing=14, allowed_mismatches=allowed)
                ),
                set(),
            )

    def test_no_footprint_ends_on_a_mismatch(self):
        # The 5' end of a footprint is where the primer stops annealing, so that base pairs
        template = str(self.template_dseqrecord().seq).upper()
        sequences = {p['name'].strip(): p['sequence'].upper() for p in self.all_primers}
        for allowed in (0, 1, 2, 3):
            found = self.found_sites(self.annotate(self.all_primers, minimal_annealing=14, allowed_mismatches=allowed))
            self.assertNotEqual(found, set())
            for label, start, end, strand in found:
                footprint = template[start:end]
                if strand == -1:
                    footprint = reverse_complement(footprint)
                # Both are read 5'->3' along the primer, so index 0 is its 5'-most bound base
                self.assertEqual(
                    footprint[0],
                    sequences[label][-(end - start)],
                    f'{label} {start}..{end} ends on a mismatch with budget {allowed}',
                )

    def test_mismatches_do_not_shrink_the_footprint_below_minimal_annealing(self):
        # A candidate whose perfect run is shorter than the minimal annealing length must not
        # be annotated as a shorter feature
        for allowed in (0, 1, 2, 3):
            found = self.found_sites(self.annotate(self.all_primers, minimal_annealing=18, allowed_mismatches=allowed))
            for label, start, end, _ in found:
                self.assertGreaterEqual(end - start, 18, f'{label} annotated over only {end - start} bp')

    def test_mismatch_on_the_3prime_base_rejects_the_site(self):
        # A polymerase does not extend from an unpaired 3' end, so such a site does not prime
        # whatever the mismatch budget. gfp-genomF binds at 1530..1549 with a perfect match.
        (primer,) = self.named('gfp-genomF')
        mutated_3prime = mutate_base(primer['sequence'], len(primer['sequence']) - 1)
        mutated_5prime = mutate_base(primer['sequence'], 0)

        for allowed in (0, 1, 2):
            response = self.annotate(
                [{**primer, 'sequence': mutated_3prime}], minimal_annealing=14, allowed_mismatches=allowed
            )
            self.assertEqual(self.found_sites(response), set(), f'3-prime mismatch annotated with budget {allowed}')

        # The same mismatch on the 5' end is only a shorter footprint. A budget does not
        # extend it over that base, which does not pair and so does not anneal
        for allowed in (0, 1, 2):
            response = self.annotate(
                [{**primer, 'sequence': mutated_5prime}], minimal_annealing=14, allowed_mismatches=allowed
            )
            ((_, start, end, _),) = self.found_sites(response)
            self.assertEqual((start, end), (1530, 1549))

    def test_perfect_matches_are_unaffected_by_the_mismatch_budget(self):
        # M13R matches perfectly over its whole length, so the budget changes nothing
        for allowed in (0, 1, 2, 3):
            response = self.annotate(self.named('M13R'), minimal_annealing=14, allowed_mismatches=allowed)
            self.assertEqual(self.found_sites(response), {('M13R', 503, 519, 1)})

    def test_site_spanning_the_origin(self):
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT', circular=True)
        # ACGTCCCGT covers the last 4 and the first 5 bases; ACGGGACGT is its reverse complement
        for sequence, expected_location in (
            ('ACGTCCCGT', 'join(23..26,1..5)'),
            ('ACGGGACGT', 'complement(join(23..26,1..5))'),
        ):
            response = self.annotate(
                [{'id': 2, 'name': 'origin_spanner', 'sequence': sequence}],
                sequence=format_sequence_genbank(template).model_dump(),
                minimal_annealing=9,
            )
            self.assertEqual(response.status_code, 200)
            self.assertIn(expected_location, response.json()['file_content'])

    def test_site_with_a_mismatch_spanning_the_origin(self):
        # With a mismatch, pydna only returns the 3 bases of the primer past the origin, and the
        # rest of the site is before it. The same site is found wherever the origin is
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT', circular=True)
        primer = [{'id': 2, 'name': 'origin_spanner', 'sequence': 'ACGTCACGT'}]
        for shift, expected_location in ((0, 'join(23..26,1..5)'), (22, '1..9')):
            response = self.annotate(
                primer,
                sequence=format_sequence_genbank(template.shifted(shift)).model_dump(),
                minimal_annealing=8,
                allowed_mismatches=1,
            )
            self.assertIn(expected_location, response.json()['file_content'])
            (site,) = self.sites(response)
            self.assertEqual(site['mismatches'], 1)

    def test_primer_longer_than_a_circular_sequence(self):
        # The match returned by pydna already ends in the second copy of the sequence. The site
        # covers the whole molecule, and not more: the base before it is its last one
        template = Dseqrecord('ACGTTGCA', circular=True)
        response = self.annotate(
            [{'id': 2, 'name': 'long', 'sequence': 'G' * 17 + 'CAACGTTG'}],
            sequence=format_sequence_genbank(template).model_dump(),
            minimal_annealing=8,
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn('/label="long"', response.json()['file_content'])
        sites = {(site['strand'], site['end'] - site['start']) for site in self.sites(response)}
        self.assertIn((1, 8), sites)
        self.assertTrue(all(length <= len(template) for _, length in sites))

    def test_linear_sequence_does_not_wrap(self):
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT', circular=False)
        response = self.annotate(
            [{'id': 2, 'name': 'origin_spanner', 'sequence': 'ACGTCCCGT'}],
            sequence=format_sequence_genbank(template).model_dump(),
            minimal_annealing=9,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.found_sites(response), set())

    def test_linear_sequence_finds_ordinary_sites(self):
        # A linear template only loses the sites spanning the origin, the rest are found as usual
        template = Dseqrecord('CCCGTAAAAACGTTTTTGGGGGACGT', circular=False)
        for sequence, strand in (('GTAAAAACGTTTTTG', 1), ('CAAAAACGTTTTTAC', -1)):
            response = self.annotate(
                [{'id': 2, 'name': 'internal', 'sequence': sequence}],
                sequence=format_sequence_genbank(template).model_dump(),
                minimal_annealing=15,
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual(self.found_sites(response), {('internal', 3, 18, strand)})

    def test_too_many_binding_sites(self):
        template = Dseqrecord('AT' * 5000, circular=True)
        primers = [{'id': 2, 'name': 'short', 'sequence': 'ATATATATATATAT'}]
        response = self.annotate(primers, sequence=format_sequence_genbank(template).model_dump())
        self.assertEqual(response.status_code, 400)
        self.assertIn('Too many binding sites', response.json()['detail'])

    def test_sites_left_out_by_minimal_tm_count_towards_the_limit(self):
        # The limit is on the work, not on the features returned
        template = Dseqrecord('AT' * 5000, circular=True)
        primers = [{'id': 2, 'name': 'short', 'sequence': 'ATATATATATATAT'}]
        response = self.annotate(primers, sequence=format_sequence_genbank(template).model_dump(), minimal_tm=90)
        self.assertEqual(response.status_code, 400)
        self.assertIn('Too many binding sites', response.json()['detail'])

    def test_no_primers(self):
        response = self.annotate([])
        self.assertEqual(response.status_code, 422)


class PrimerBindingSitesThermodynamicsTest(PrimerBindingSitesFixture, unittest.TestCase):
    """Melting temperatures and GC content of the binding sites.

    Every site carries two melting temperatures: that of the stretch which is actually
    bound, and that of the whole primer. They only differ where the primer does not anneal
    over its full length. The GC content is that of the bound stretch alone.
    """

    # The primer concentration the program that produced the reference file feeds to primer3.
    # At the default 50 nM the melting temperatures come out about 3.4 degrees lower.
    reference_settings = {'primer_dna_conc': 500, 'primer_salt_monovalent': 50, 'primer_salt_divalent': 1.5}

    # Read from the reference file. All of these anneal over their whole length, so the two
    # melting temperatures are the same and comparing either one against the reference works.
    reference_melting_temperatures = {
        'M13R': 51.0,
        '(7) 35S_Nuc1F': 61.7,
        '(1) 35S_Inter1F': 62.5,
        'gfp-genomF': 63.3,
        'M13F': 58.4,
        'NPTRgenom': 59.7,
        '(6) 35S_Inter3R': 59.0,
    }

    # Same primers, GC content in percent as the reference file gives it
    reference_gc_content = {
        'M13R': 43.8,
        '(7) 35S_Nuc1F': 47.6,
        '(1) 35S_Inter1F': 47.6,
        'gfp-genomF': 55.0,
        'M13F': 52.9,
        'NPTRgenom': 50.0,
        '(6) 35S_Inter3R': 40.9,
    }

    def test_melting_temperatures_match_the_reference(self):
        response = self.annotate(self.all_primers, settings=self.reference_settings, minimal_annealing=14)
        sites = self.sites_by_name(response)
        for name, tm in self.reference_melting_temperatures.items():
            self.assertAlmostEqual(sites[name]['tm'], tm, delta=0.2, msg=name)
            self.assertAlmostEqual(sites[name]['primer_tm'], tm, delta=0.2, msg=name)

    def test_gc_content_matches_the_reference(self):
        sites = self.sites_by_name(self.annotate(self.all_primers, minimal_annealing=14))
        for name, gc in self.reference_gc_content.items():
            self.assertAlmostEqual(sites[name]['gc_content'], gc, delta=0.1, msg=name)

    def test_partially_annealing_primer_is_measured_over_the_bound_stretch(self):
        # pAF binds twice: over its whole length, and over its 3'-most 21 bases
        response = self.annotate(self.named('pAF'), settings=self.reference_settings, minimal_annealing=14)
        sites = {(site['start'], site['end']): site for site in self.sites(response)}

        full = sites[(2207, 2232)]
        self.assertAlmostEqual(full['tm'], full['primer_tm'])
        self.assertAlmostEqual(full['gc_content'], 44.0, delta=0.1)

        # The 4 unpaired bases at the 5' end count towards neither the melting temperature
        # of the duplex nor its GC content, so both are lower than for the whole primer
        partial = sites[(3809, 3830)]
        self.assertAlmostEqual(partial['tm'], 59.8, delta=0.2)
        self.assertAlmostEqual(partial['primer_tm'], 64.9, delta=0.2)
        self.assertAlmostEqual(partial['gc_content'], 38.1, delta=0.1)

    def test_melting_temperatures_are_written_to_the_genbank(self):
        response = self.annotate(self.named('M13R'), settings=self.reference_settings, minimal_annealing=14)
        (site,) = self.sites(response)
        self.assertEqual(
            {key: site[key] for key in ('mismatches', 'tm', 'primer_tm', 'gc_content')},
            {'mismatches': 0, 'tm': 51.0, 'primer_tm': 51.0, 'gc_content': 43.8},
        )

    def test_settings_change_the_melting_temperature(self):
        low = self.annotate(self.named('M13R'), settings={'primer_dna_conc': 50}, minimal_annealing=14)
        high = self.annotate(self.named('M13R'), settings=self.reference_settings, minimal_annealing=14)
        self.assertLess(self.sites_by_name(low)['M13R']['tm'], self.sites_by_name(high)['M13R']['tm'])

    def test_minimal_tm_filters_out_the_coldest_sites(self):
        without_filter = self.annotate(self.all_primers, settings=self.reference_settings, minimal_annealing=14)
        with_filter = self.annotate(
            self.all_primers, settings=self.reference_settings, minimal_annealing=14, minimal_tm=60
        )
        kept = self.sites_by_name(with_filter)
        self.assertLess(len(kept), len(self.sites_by_name(without_filter)))
        # M13R melts at 51 degrees, gfp-genomF at 63.2
        self.assertNotIn('M13R', kept)
        self.assertIn('gfp-genomF', kept)
        for site in kept.values():
            self.assertGreaterEqual(site['tm'], 60)

    # gfp-genomF matches perfectly over its 20 bases at 1529..1549
    perfect_primer = 'AGTGGAGAGGGTGAAGGTGA'
    tail = 'GCGCGGATCCTT'

    def tm_of(self, sequence, **params):
        """The melting temperature of the bound stretch of the only site of one primer."""
        (entry,) = self.bound_entries(
            [{'id': 2, 'name': 'test', 'sequence': sequence}],
            settings=self.reference_settings,
            minimal_annealing=14,
            **params,
        )
        return entry['tm']

    def test_the_mismatch_budget_alone_does_not_change_the_melting_temperature(self):
        # A primer that matches perfectly forms the same duplex whatever the budget, so
        # allowing mismatches must not move its melting temperature
        reference = self.tm_of(self.perfect_primer, allowed_mismatches=0)
        for allowed in (1, 2, 3):
            self.assertAlmostEqual(self.tm_of(self.perfect_primer, allowed_mismatches=allowed), reference)

    def test_a_5prime_tail_does_not_change_the_melting_temperature(self):
        # Only the part that anneals is measured, and the tail is not part of it
        reference = self.tm_of(self.perfect_primer, allowed_mismatches=0)
        for allowed in (0, 1, 2, 3):
            self.assertAlmostEqual(self.tm_of(self.tail + self.perfect_primer, allowed_mismatches=allowed), reference)

    def test_a_mismatch_lowers_the_melting_temperature(self):
        # primer3 has no parameters for mismatched pairs, so on its own it would report a
        # duplex with a mismatch as barely colder than the perfect one
        perfect = self.tm_of(self.perfect_primer, allowed_mismatches=0)
        one = self.tm_of(mutate_base(self.perfect_primer, 10), allowed_mismatches=1)
        two = self.tm_of(mutate_base(mutate_base(self.perfect_primer, 5), 12), allowed_mismatches=2)
        self.assertLess(one, perfect - 3)
        self.assertLess(two, one - 3)

    def test_a_mismatch_under_a_5prime_tail_lowers_the_melting_temperature_the_same(self):
        mutated = mutate_base(self.perfect_primer, 10)
        self.assertAlmostEqual(
            self.tm_of(self.tail + mutated, allowed_mismatches=1),
            self.tm_of(mutated, allowed_mismatches=1),
        )

    def test_adjacent_mismatches_have_no_melting_temperature(self):
        # The nearest-neighbour model has no parameters for a tandem mismatch, and a number
        # that is known to be wrong is worse than none. The site is still annotated, without tm
        sequence = self.perfect_primer[:9] + 'TT' + self.perfect_primer[11:]
        (entry,) = self.bound_entries(
            [{'id': 2, 'name': 'test', 'sequence': sequence}],
            settings=self.reference_settings,
            minimal_annealing=14,
            allowed_mismatches=2,
        )
        self.assertNotIn('tm', entry)
        self.assertEqual(entry['mismatches'], 2)
        self.assertEqual((entry['start'], entry['end']), (1529, 1549))
        self.assertIn('primer_tm', entry)

    def test_minimal_tm_accounts_for_the_mismatches(self):
        # This primer anneals over its whole length, so the melting temperature of the whole
        # primer is what the bound stretch would melt at if the mismatch were ignored. Just
        # below it, the filter has to drop the site anyway, because the mismatch is not free
        mutated = [{'id': 2, 'name': 'test', 'sequence': mutate_base(self.perfect_primer, 10)}]
        (entry,) = self.bound_entries(
            mutated, settings=self.reference_settings, minimal_annealing=14, allowed_mismatches=1
        )
        self.assertEqual(entry['end'] - entry['start'], len(self.perfect_primer))
        threshold = entry['primer_tm'] - 0.5
        self.assertLess(entry['tm'], threshold)
        self.assertEqual(
            self.bound_entries(
                mutated,
                settings=self.reference_settings,
                minimal_annealing=14,
                allowed_mismatches=1,
                minimal_tm=threshold,
            ),
            [],
        )

    def test_a_site_without_a_melting_temperature_is_not_filtered_out(self):
        # There is nothing to decide on, so the filter leaves it alone
        sequence = self.perfect_primer[:9] + 'TT' + self.perfect_primer[11:]
        (entry,) = self.bound_entries(
            [{'id': 2, 'name': 'test', 'sequence': sequence}],
            settings=self.reference_settings,
            minimal_annealing=14,
            allowed_mismatches=2,
            minimal_tm=80,
        )
        self.assertNotIn('tm', entry)

    def test_minimal_tm_filters_on_the_bound_stretch_not_the_whole_primer(self):
        # The 21 bp site of pAF melts at 59.8, the whole primer at 64.9: filtering at 60
        # must drop that site, and keep only the one where pAF anneals over its full length
        response = self.annotate(
            self.named('pAF'), settings=self.reference_settings, minimal_annealing=14, minimal_tm=60
        )
        self.assertEqual(self.found_sites(response), {('pAF', 2207, 2232, 1)})
