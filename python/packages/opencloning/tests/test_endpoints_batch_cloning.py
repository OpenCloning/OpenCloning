from fastapi.testclient import TestClient
import csv
import io
import unittest
import zipfile
import pytest
import os
from unittest.mock import AsyncMock, patch

from opencloning.dna_functions import read_dsrecord_from_json
from opencloning.batch_cloning.gsb import MAX_HEADER_WARNINGS, warning_header
from opencloning.pydantic_models import BaseCloningStrategy
import opencloning.main as _main
from opencloning_linkml.datamodel import (
    TextFileSequence,
)
from pydna.parsers import parse as pydna_parse
from pydna.opencloning_models import TextFileSequence as PydnaTextFileSequence
from pydna.opencloning_models import SequenceLocationStr

test_files = os.path.join(os.path.dirname(__file__), 'test_files')

client = TestClient(_main.app)


class ZiqiangEtAl2024Test(unittest.TestCase):
    def test_ziqiang_et_al_2024(self):
        # Default call should produce the desired product
        protospacers = [
            'GCTGGCTAACCGTGAGGGGA',
            'CCGTGTACTGTAGTTACAGT',
            'TGTGGTTCCCCGGCCGTCTT',
            'ATACTCTAGTCCTCAACGCC',
        ]
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=protospacers)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload['primers']), 14)
        # Find the LR source
        lr_source = next(s for s in payload['sources'] if s['type'] == 'GatewaySource' and s['reaction_type'] == 'LR')
        self.assertIsNotNone(lr_source)
        # Get the output sequence
        seq_id = lr_source['id']
        seq = next(s for s in payload['sequences'] if s['id'] == seq_id)
        self.assertIsNotNone(seq)
        dseq = read_dsrecord_from_json(TextFileSequence.model_validate(seq))
        self.assertEqual(dseq.name, 'expression_clone')
        self.assertEqual(dseq.seguid(), 'cdseguid=kzzhO-94Zw1KwHwS1vRcggoXxqU')

        # If we stop after BP, we should get the same sequence
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=protospacers, params={'until_bp': True})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload['primers']), 14)
        # No LR should exist
        lr_source = next(
            (s for s in payload['sources'] if s['type'] == 'GatewaySource' and s['reaction_type'] == 'LR'), None
        )
        self.assertIsNone(lr_source)
        bp_source = next(
            (s for s in payload['sources'] if s['type'] == 'GatewaySource' and s['reaction_type'] == 'BP'), None
        )
        self.assertIsNotNone(bp_source)
        seq = next(s for s in payload['sequences'] if s['id'] == bp_source['id'])
        self.assertIsNotNone(seq)
        dseq = read_dsrecord_from_json(TextFileSequence.model_validate(seq))
        self.assertEqual(dseq.name, 'entry_clone')
        self.assertEqual(dseq.seguid(), 'cdseguid=UC2hIJs2Ba3M6he3oUOoLf-I1to')

    def test_protospacer_validation(self):

        # Test that the protospacers are valid
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=[])
        self.assertEqual(response.status_code, 422)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=[''])
        self.assertEqual(response.status_code, 400)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=['A'])
        self.assertEqual(response.status_code, 400)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=['A' * 21])
        self.assertEqual(response.status_code, 400)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=['b' * 20])
        self.assertEqual(response.status_code, 400)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=['A' * 8 + 'AACA' + 'A' * 8])
        self.assertEqual(response.status_code, 400)
        response = client.post('/batch_cloning/ziqiang_et_al2024', json=['A' * 8 + 'GCTT' + 'A' * 8])
        self.assertEqual(response.status_code, 400)
        response = client.post(
            '/batch_cloning/ziqiang_et_al2024', json=['A' * 8 + 'ACCA' + 'A' * 8, 'T' * 8 + 'ACCA' + 'T' * 8]
        )
        self.assertEqual(response.status_code, 400)


@pytest.mark.xfail(reason='External GoldenBraid service is down', strict=False)
class BatchDomesticateTest(unittest.TestCase):

    def test_full_length_fasta_runs_and_writes_strategy_json(self):
        with open(f'{test_files}/ase1_cerevisiae.fasta', 'r', encoding='utf-8') as f:
            file_content = f.read()
        payload = {
            'sequence': {
                'id': 1,
                'file_content': file_content,
                'sequence_file_format': 'fasta',
                'overhang_crick_3prime': 0,
                'overhang_watson_3prime': 0,
            },
            'location': '1..2724',
            'part_name': 'ase1_cerevisiae',
            'prefix': '',
            'suffix': '',
            'category': 'CDS (B3-B4-B5)',
            'enzymes': ['BsmBI', 'BsaI'],
            'cloning_type': 'domestication',
        }

        response = client.post('/batch_cloning/domesticate', json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['primers']), 4)
        self.assertEqual(len(response.json()['sequences']), 5)

        payload['cloning_type'] = 'synthesis'
        response = client.post('/batch_cloning/domesticate', json=payload)
        self.assertEqual(len(response.json()['primers']), 0)
        self.assertEqual(len(response.json()['sequences']), 4)

    def test_page_error(self):

        seqr = pydna_parse(f'{test_files}/dummy_EcoRI.fasta')
        pydna_seq = PydnaTextFileSequence.from_dseqrecord(seqr[0])
        payload = {
            'sequence': pydna_seq.model_dump(),
            'location': '1..18',
            'part_name': 'dummy_EcoRI',
            'prefix': '',
            'suffix': '',
            'category': 'CDS (B3-B4-B5)',
            'enzymes': ['BsmBI', 'BsaI'],
            'cloning_type': 'domestication',
        }
        response = client.post('/batch_cloning/domesticate', json=payload)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['detail'], 'Given seq must be at least 70 base pairs')

    def test_validation_errors(self):

        seqr = pydna_parse(f'{test_files}/dummy_EcoRI.fasta')
        pydna_seq = PydnaTextFileSequence.from_dseqrecord(seqr[0])
        root_payload = {
            'sequence': pydna_seq.model_dump(),
            'location': '1..18',
            'part_name': 'dummy_EcoRI',
            'prefix': '',
            'suffix': '',
            'category': 'CDS (B3-B4-B5)',
            'enzymes': ['BsmBI', 'BsaI'],
            'cloning_type': 'domestication',
        }
        dummy_strategy = {
            'sequences': [],
            'sources': [],
            'primers': [],
            'description': '',
            'files': None,
            'schema_version': '1.0.0',
            'backend_version': None,
            'frontend_version': None,
        }

        with patch(
            'opencloning.batch_cloning.domesticate._run_cloning_workflow',
            new=AsyncMock(return_value=dummy_strategy),
        ) as mocked_workflow:
            # Invalid category should fail before workflow/network is called
            payload = root_payload | {'category': 'NOT_A_CATEGORY'}
            response = client.post('/batch_cloning/domesticate', json=payload)
            self.assertEqual(response.status_code, 422)
            mocked_workflow.assert_not_awaited()

            # Invalid enzyme should fail before workflow/network is called
            payload = root_payload | {'enzymes': ['EcoRI']}
            response = client.post('/batch_cloning/domesticate', json=payload)
            self.assertEqual(response.status_code, 422)
            mocked_workflow.assert_not_awaited()

            # Empty enzyme list should fail before workflow/network is called
            payload = root_payload | {'enzymes': []}
            response = client.post('/batch_cloning/domesticate', json=payload)
            self.assertEqual(response.status_code, 422)
            mocked_workflow.assert_not_awaited()

            # Empty category requires prefix/suffix to be valid 4bp ACGT strings
            payload = root_payload | {'category': None, 'prefix': 'AAT', 'suffix': 'GCTX'}
            response = client.post('/batch_cloning/domesticate', json=payload)
            self.assertEqual(response.status_code, 400)
            self.assertIn('prefix and suffix must be exactly 4 bp', response.json()['detail'])
            mocked_workflow.assert_not_awaited()

            # A valid payload should pass validation and call workflow
            payload = root_payload | {'category': None, 'prefix': 'aatg', 'suffix': 'gctt'}
            response = client.post('/batch_cloning/domesticate', json=payload)
            self.assertEqual(response.status_code, 200)
            mocked_workflow.assert_awaited_once()

    def test_compound_location(self):
        seq = pydna_parse('packages/opencloning/tests/test_files/ase1.gb')[0]
        feat = next(f for f in seq.features if f.type == 'CDS')
        payload = {
            'sequence': PydnaTextFileSequence.from_dseqrecord(seq).model_dump(),
            'location': SequenceLocationStr.from_biopython_location(feat.location),
            'part_name': 'ase1_cds',
            'prefix': '',
            'suffix': '',
            'category': 'CDS (B3-B4-B5)',
            'enzymes': ['BsmBI', 'BsaI'],
            'cloning_type': 'domestication',
        }
        response = client.post('/batch_cloning/domesticate', json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['primers']), 4)

        payload['cloning_type'] = 'synthesis'
        response = client.post('/batch_cloning/domesticate', json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['primers']), 0)


class GSBTest(unittest.TestCase):
    """Genetic Systems Builder style output (synthetic, random sequences) turned into strategies."""

    files_dir = os.path.join(test_files, 'gsb')

    def read(self, kind: str) -> str:
        with open(os.path.join(self.files_dir, f'GSB_{kind}_test.csv'), newline='') as f:
            return f.read()

    def post(self, overview=None, oligopool=None, primers=None, **data):
        files = {
            'overview': ('overview.csv', overview if overview is not None else self.read('Overview')),
            'oligopool': ('oligopool.csv', oligopool if oligopool is not None else self.read('Oligopool')),
            'primers': ('primers.csv', primers if primers is not None else self.read('Primers')),
        }
        return client.post('/batch_cloning/gsb', files=files, data=data)

    def unzip(self, response) -> zipfile.ZipFile:
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['content-type'], 'application/zip')
        return zipfile.ZipFile(io.BytesIO(response.content))

    def summary(self, archive: zipfile.ZipFile) -> dict[str, dict]:
        reader = csv.DictReader(io.StringIO(archive.read('summary.csv').decode()))
        return {row['name']: row for row in reader}

    def cds_features(self, archive: zipfile.ZipFile, name: str):
        strategy = BaseCloningStrategy.model_validate_json(archive.read(f'{name}.json'))
        products = [read_dsrecord_from_json(s) for s in strategy.sequences]
        product = next(p for p in products if p.name == name)
        return [f for f in product.features if f.type == 'CDS']

    def test_builds_one_strategy_per_assembly(self):
        archive = self.unzip(self.post())
        self.assertEqual(sorted(archive.namelist()), ['DemoLong.json', 'Demo_1.json', 'Demo_3.json', 'summary.csv'])
        summary = self.summary(archive)
        self.assertEqual({row['status'] for row in summary.values()}, {'ok'})
        self.assertEqual(
            {name: row['oligos'] for name, row in summary.items()}, {'Demo_1': '3', 'Demo_3': '2', 'DemoLong': '17'}
        )
        self.assertEqual(
            {name: row['length_bp'] for name, row in summary.items()},
            {'Demo_1': '472', 'Demo_3': '413', 'DemoLong': '1076'},
        )

        # The strategy has the oligos, the PCRs, the digests of the terminal oligos and the assembly
        strategy = BaseCloningStrategy.model_validate_json(archive.read('Demo_1.json'))
        source_types = sorted(source.type for source in strategy.sources)
        self.assertEqual(source_types.count('ManuallyTypedSource'), 3)
        self.assertEqual(source_types.count('PCRSource'), 3)
        self.assertEqual(source_types.count('RestrictionEnzymeDigestionSource'), 2)
        self.assertEqual(source_types.count('RestrictionAndLigationSource'), 1)
        self.assertEqual(len(strategy.primers), 2)

    def test_reverse_complement_overhangs_are_reported(self):
        summary = self.summary(self.unzip(self.post()))
        self.assertEqual(summary['Demo_1']['warnings'], '')
        self.assertIn('overhangs 15 (CTAA) and 17 (TTAG) are reverse complements', summary['DemoLong']['warnings'])

    def test_orfs_are_annotated(self):
        archive = self.unzip(self.post(min_orf_aa='100'))
        summary = self.summary(archive)
        for name in ('Demo_1', 'Demo_3', 'DemoLong'):
            features = self.cds_features(archive, name)
            self.assertEqual(len(features), int(summary[name]['orfs']))
            self.assertGreater(len(features), 0)
        # DemoLong has a designed ORF of 300 aa, and no ORF is within another one
        locations = [(int(f.location.start), int(f.location.end)) for f in self.cds_features(archive, 'DemoLong')]
        self.assertIn(300, [(end - start) // 3 - 1 for start, end in locations])
        for i, (start, end) in enumerate(locations):
            for j, (other_start, other_end) in enumerate(locations):
                self.assertFalse(i != j and other_start <= start and end <= other_end)

        # A threshold above the length of the parts leaves no annotation
        archive = self.unzip(self.post(min_orf_aa='5000'))
        self.assertEqual({row['orfs'] for row in self.summary(archive).values()}, {'0'})
        self.assertEqual(self.cds_features(archive, 'DemoLong'), [])

    def test_failed_assembly_does_not_stop_the_others(self):
        # Without its last oligo, assembly 2 cannot be built
        oligopool = '\n'.join(line for line in self.read('Oligopool').splitlines() if not line.startswith('A2-O1'))
        archive = self.unzip(self.post(oligopool=oligopool))
        self.assertEqual(sorted(archive.namelist()), ['DemoLong.json', 'Demo_1.json', 'summary.csv'])
        summary = self.summary(archive)
        self.assertEqual(summary['Demo_3']['status'], 'failed')
        self.assertEqual(summary['Demo_3']['message'], 'Expected 2 oligos, found 1')
        self.assertEqual(summary['Demo_1']['status'], 'ok')

    def test_assembly_with_invalid_values_does_not_stop_the_others(self):
        # A value of the overview file that cannot be used is reported as a failed assembly, not as an
        # error of the whole request
        overview = self.read('Overview')
        self.assertIn(',3,100.00,', overview)
        summary = self.summary(self.unzip(self.post(overview=overview.replace(',3,100.00,', ',three,100.00,'))))
        self.assertEqual(summary['Demo_1']['status'], 'failed')
        self.assertEqual(summary['Demo_1']['message'], 'number_oligos is not a number: three')
        self.assertEqual(summary['Demo_3']['status'], 'ok')

        # A sequence that pydna cannot read (here because it is not ASCII) is reported the same way
        primers = self.read('Primers')
        summary = self.summary(
            self.unzip(self.post(primers=primers.replace('ACCAACAGGATCTTGTCG', 'ACCAACAGGÄTCTTGTCG')))
        )
        self.assertEqual(summary['Demo_1']['status'], 'failed')
        self.assertIn('UnicodeEncodeError', summary['Demo_1']['message'])
        self.assertEqual(summary['Demo_3']['status'], 'ok')

    def test_product_that_differs_from_the_overview(self):
        # Changing a base of the sequence in the overview file: the strategy is kept, but flagged
        overview = self.read('Overview')
        row = next(line for line in overview.splitlines() if line.startswith('2,'))
        # The sequence is the last column, and its middle base is changed
        head, sequence = row.rsplit(',', 1)
        middle = len(sequence) // 2
        changed = f'{head},{sequence[:middle]}{"A" if sequence[middle] != "A" else "C"}{sequence[middle + 1 :]}'
        self.assertNotEqual(row, changed)
        archive = self.unzip(self.post(overview=overview.replace(row, changed)))
        summary = self.summary(archive)
        self.assertEqual(summary['Demo_3']['status'], 'differs_from_gsb')
        self.assertIn('Demo_3.json', archive.namelist())

    def test_invalid_files(self):
        overview = self.read('Overview')
        oligopool = self.read('Oligopool')
        primers = self.read('Primers')
        # A row with fewer values than the header: the sequence of the first oligo is missing
        oligo_rows = oligopool.splitlines()
        cases = {
            'The overview file has no column sequence': {'overview': overview.replace('sequence', 'seq', 1)},
            'The primers file has no rows': {'primers': primers.splitlines()[0]},
            'Oligo name oligo1 in the oligopool file is not of the form': {
                'oligopool': oligopool.replace('A0-O0', 'oligo1')
            },
            'Assembly names must be unique': {'overview': overview.replace('Demo_3', 'Demo_1')},
            # Two names that are different, but give the same file name for their strategy
            'must stay different once the characters that cannot be in a file name are replaced': {
                'overview': overview.replace('Demo_3', 'Demo/1')
            },
            'Line 2 of the oligopool file has no sequence': {
                'oligopool': '\n'.join([oligo_rows[0], oligo_rows[1].split(',')[0], *oligo_rows[2:]])
            },
            'Line 2 of the primers file has no primer_5p_sequence': {
                'primers': primers.replace('0,ACCAACAGGATCTTGTCG,', '0,,', 1)
            },
        }
        for message, files in cases.items():
            with self.subTest(message):
                response = self.post(**files)
                self.assertEqual(response.status_code, 400)
                self.assertIn(message, response.json()['detail'])

        response = self.post(overview=b'\xff\xfe\x00\x01')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.post(min_orf_aa='0').status_code, 422)

    def test_page(self):
        response = client.get('/batch_cloning/gsb')
        self.assertEqual(response.status_code, 200)
        self.assertIn('text/html', response.headers['content-type'])
        self.assertIn('GSB_Overview', response.text)

    def test_warnings_are_in_the_header(self):
        # Only the reverse complement overhangs of DemoLong
        response = self.post()
        self.unzip(response)
        self.assertEqual(
            response.headers['x-warning'],
            'DemoLong: overhangs 15 (CTAA) and 17 (TTAG) are reverse complements, so oligos 15-16 can also go in inverted',
        )

        # Also the assemblies that fail
        oligopool = '\n'.join(line for line in self.read('Oligopool').splitlines() if not line.startswith('A2-O1'))
        response = self.post(oligopool=oligopool)
        self.assertEqual(
            response.headers['x-warning'].split(';')[0],
            'Demo_3: Expected 2 oligos, found 1',
        )
        self.assertEqual(len(response.headers['x-warning'].split(';')), 2)

        # No warnings, no header
        overview = '\n'.join(line for line in self.read('Overview').splitlines() if not line.startswith('106,'))
        response = self.post(overview=overview)
        self.assertNotIn('x-warning', response.headers)

    def test_warning_header_is_short_and_printable_ascii(self):
        messages = [f'message {i}; with a semicolon' for i in range(25)]
        shown = warning_header(messages).split(';')
        # The ';' of a message does not split it in two
        self.assertEqual(len(shown), MAX_HEADER_WARNINGS + 1)
        self.assertEqual(shown[0], 'message 0, with a semicolon')
        self.assertEqual(shown[-1], '5 more warnings, see summary.csv')
        self.assertEqual(warning_header(['Gén€: x']), 'G?n?: x')
        # A quoted assembly name of the overview file can have line breaks, which a header cannot
        self.assertEqual(warning_header(['line1\r\nline2: x']), 'line1  line2: x')
