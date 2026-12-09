# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx"]
# ///
"""Set up a local eLabFTW with the basics to try the OpenCloning integration.

Creates, in the team of the API key:
- Resource categories ("resource types"): plasmid, oligo, strain, allele, locus
- An empty resource template for each, in that category: plasmid-temp, oligo-temp, ...
- Two plasmids, each with a GenBank file from the tests attached
- A few primers, stored as the frontend does (sequence in a "sequence" extra field)
- Plasmids from historical_plannotate_source.json (an old-schema strategy with an AnnotationSource), stored as
  the frontend does (GenBank file + history JSON), to test loading histories with sources that no longer exist:
  - one where only the annotated (child) sequence was saved
  - one where the parent was saved first, then the child (so both have an entry and a history file)

Anything that already exists with the same name is reused, so it can be run more than once.

API docs: https://doc.elabftw.net/api/elabapi-html/

Usage: uv run setup_elabftw.py [--url https://localhost]
"""

import argparse
import getpass
import json
import sys
from pathlib import Path

import httpx

REPO_ROOT = Path(__file__).resolve().parents[2]
TEST_FILES = REPO_ROOT / 'python' / 'packages' / 'opencloning' / 'tests' / 'test_files'

CATEGORIES = {
    'plasmid': '29a3e7',
    'oligo': 'e7a329',
    'strain': '29e7a3',
    'allele': 'a329e7',
    'locus': 'e72929',
}

PLASMIDS = [
    {
        'title': 'pFA6a-hphMX6',
        'file': TEST_FILES / 'pFA6a-hphMX6.gb',
        'body': '<p>Plasmid with the hphMX6 cassette (hygromycin resistance), for PCR-based gene targeting in yeast.</p>',
    },
    {
        'title': 'pAG25',
        'file': TEST_FILES / 'pAG25.gb',
        'body': '<p>Plasmid with the natMX4 cassette (nourseothricin resistance). Dummy text for testing.</p>',
    },
]

# Primers that bind the plasmids above, so they can be used in a PCR in OpenCloning:
# the first two are the F1/R1 sites flanking the cassette of pFA6a-hphMX6,
# the last two amplify the natMX4 cassette of pAG25 (TEF promoter to TEF terminator)
PRIMERS = [
    {'title': 'pFA6a_F1', 'sequence': 'CGGATCCCCGGGTTAATTAA'},
    {'title': 'pFA6a_R1', 'sequence': 'GAATTCGAGCTCGTTTAAAC'},
    {'title': 'TEF_pro_fwd', 'sequence': 'AGCTTGCCTTGTCCCCGCCG'},
    {'title': 'TEF_ter_rev', 'sequence': 'TCGACACTGGATGGCGGCGT'},
]


HISTORICAL_STRATEGY = Path(__file__).resolve().parent / 'historical_plannotate_source.json'
HISTORICAL_PARENT_ID = 1  # UploadedFileSource (pFA6a-kanMX6.fasta)
HISTORICAL_CHILD_ID = 2  # AnnotationSource (pLannotate) of the parent
HISTORICAL_CHILD_ONLY_TITLE = 'pFA6a-kanMX6-plannotate-child-only'
HISTORICAL_PARENT_TITLE = 'pFA6a-kanMX6-plannotate-parent'
HISTORICAL_CHILD_TITLE = 'pFA6a-kanMX6-plannotate-child'


class ELabFTWError(Exception):
    pass


def check(response: httpx.Response) -> httpx.Response:
    if response.is_error:
        try:
            detail = response.json().get('description', response.text)
        except ValueError:
            detail = response.text
        raise ELabFTWError(f"{response.request.method} {response.request.url} -> {response.status_code}: {detail}")
    return response


def created_id(response: httpx.Response) -> int:
    """eLabFTW returns the URL of a created object in the location header"""
    return int(check(response).headers['location'].rstrip('/').split('/')[-1])


def get_or_create_category(client: httpx.Client, existing: list[dict], name: str, color: str) -> int:
    for category in existing:
        if category['title'] == name:
            print(f'  category {name!r} already exists (id {category["id"]})')
            return category['id']
    category_id = created_id(
        client.post(
            '/api/v2/teams/current/resources_categories',
            json={'name': name, 'color': color},
        )
    )
    print(f"  created category {name!r} (id {category_id})")
    return category_id


def get_or_create_template(client: httpx.Client, existing: list[dict], title: str, category_id: int) -> int:
    for template in existing:
        if template['title'] == title:
            print(f'  template {title!r} already exists (id {template["id"]})')
            return template['id']
    template_id = created_id(client.post('/api/v2/items_types', json={'title': title, 'category': category_id}))
    print(f"  created template {title!r} (id {template_id})")
    return template_id


def find_item(client: httpx.Client, category_id: int, title: str) -> int | None:
    # In v6 the filter is "category" (the frontend still uses the older "cat")
    items = check(client.get('/api/v2/items', params={'category': category_id, 'limit': 9999})).json()
    for item in items:
        if item['title'] == title:
            return item['id']
    return None


def create_item(client: httpx.Client, template_id: int, category_id: int, title: str, **fields) -> int:
    """Like the frontend: create the item from the template, then set its title and other fields"""
    item_id = created_id(client.post('/api/v2/items', json={'template': template_id}))
    check(
        client.patch(
            f"/api/v2/items/{item_id}",
            json={'title': title, 'category': category_id, **fields},
        )
    )
    return item_id


def upload_text(client: httpx.Client, item_id: int, file_name: str, content: str | bytes, comment: str):
    check(
        client.post(
            f"/api/v2/items/{item_id}/uploads",
            files={'file': (file_name, content, 'text/plain')},
            data={'comment': comment},
        )
    )


def get_sub_state(strategy: dict, sequence_id: int) -> dict:
    """Like getSubState(state, id, true) + formatStateForJsonExport in the frontend: the sequence and its
    ancestors, stopping at (but including) those already in the database"""
    sources = {s['id']: s for s in strategy['sources']}
    sequences = {s['id']: s for s in strategy['sequences']}
    source_ids = [sequence_id]
    pending = [sequence_id]
    while pending:
        source = sources[pending.pop()]
        if source['id'] != sequence_id and source['database_id']:
            continue
        for source_input in source['input']:
            parent_id = source_input['sequence']
            if parent_id in sources and parent_id not in source_ids:
                source_ids.append(parent_id)
                pending.append(parent_id)
    primer_ids = {i['sequence'] for sid in source_ids for i in sources[sid]['input'] if i['sequence'] not in sources}
    return {
        'sequences': [sequences[sid] for sid in source_ids],
        'sources': [sources[sid] for sid in source_ids],
        'description': strategy.get('description', ''),
        'primers': [p for p in strategy['primers'] if p['id'] in primer_ids],
        'backend_version': strategy['backend_version'],
        'schema_version': strategy['schema_version'],
        'frontend_version': strategy['frontend_version'],
    }


def submit_historical_sequence(
    client: httpx.Client,
    template_id: int,
    category_id: int,
    strategy: dict,
    sequence_id: int,
    title: str,
) -> int:
    """Like submitSequenceToDatabase in js/packages/opencloning-elabftw. Returns the id of the item, and sets
    the database_id of the sequence in the strategy, as the frontend does in its state after submitting."""
    source = next(s for s in strategy['sources'] if s['id'] == sequence_id)
    item_id = find_item(client, category_id, title)
    if item_id is not None:
        print(f"  plasmid {title!r} already exists (id {item_id})")
        source['database_id'] = item_id
        return item_id

    sub_state = get_sub_state(strategy, sequence_id)
    item_id = create_item(client, template_id, category_id, title)
    for parent_source in sub_state['sources']:
        if parent_source['database_id']:
            check(client.post(f"/api/v2/items/{item_id}/items_links/{parent_source['database_id']}", json={}))
    sequence = next(s for s in strategy['sequences'] if s['id'] == sequence_id)
    upload_text(
        client, item_id, f"{title}.gb", sequence['file_content'], 'resource sequence - generated by OpenCloning'
    )
    upload_text(
        client,
        item_id,
        f"{title}_history.json",
        json.dumps(sub_state, separators=(',', ':'), ensure_ascii=False).encode(),
        'history file - generated by OpenCloning',
    )
    source['database_id'] = item_id
    print(f"  created plasmid {title!r} (id {item_id}) with its history")
    return item_id


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--url', default='https://localhost', help='eLabFTW URL (default: %(default)s)')
    parser.add_argument(
        '--verify-tls',
        action='store_true',
        help='Verify the TLS certificate (off by default: the local eLabFTW uses a self-signed one)',
    )
    args = parser.parse_args()

    api_key = getpass.getpass('eLabFTW API key (read/write, from My account > API keys): ').strip()
    if not api_key:
        sys.exit('No API key given')

    with httpx.Client(
        base_url=args.url,
        headers={'Authorization': api_key},
        verify=args.verify_tls,
        timeout=30,
    ) as client:
        info = check(client.get('/api/v2/info')).json()
        print(f'Connected to eLabFTW {info.get("elabftw_version", "?")} at {args.url}')

        print('Resource categories:')
        existing_categories = check(client.get('/api/v2/teams/current/resources_categories')).json()
        category_ids = {
            name: get_or_create_category(client, existing_categories, name, color)
            for name, color in CATEGORIES.items()
        }

        print('Resource templates:')
        existing_templates = check(client.get('/api/v2/items_types', params={'limit': 9999})).json()
        template_ids = {
            name: get_or_create_template(client, existing_templates, f"{name}-temp", category_ids[name])
            for name in CATEGORIES
        }

        print('Plasmids:')
        for plasmid in PLASMIDS:
            title = plasmid['title']
            item_id = find_item(client, category_ids['plasmid'], title)
            if item_id is not None:
                print(f"  plasmid {title!r} already exists (id {item_id})")
                continue
            item_id = create_item(
                client,
                template_ids['plasmid'],
                category_ids['plasmid'],
                title,
                body=plasmid['body'],
            )
            upload_text(
                client,
                item_id,
                f"{title}.gb",
                plasmid['file'].read_bytes(),
                'resource sequence - added by setup_elabftw.py',
            )
            print(f'  created plasmid {title!r} (id {item_id}) with {plasmid["file"].name}')

        print('Primers:')
        for primer in PRIMERS:
            title = primer['title']
            item_id = find_item(client, category_ids['oligo'], title)
            if item_id is not None:
                print(f"  primer {title!r} already exists (id {item_id})")
                continue
            # Same metadata as submitPrimerToDatabase in js/packages/opencloning-elabftw
            metadata = json.dumps(
                {
                    'extra_fields': {
                        'sequence': {
                            'type': 'text',
                            'value': primer['sequence'],
                            'group_id': None,
                        }
                    }
                }
            )
            item_id = create_item(
                client,
                template_ids['oligo'],
                category_ids['oligo'],
                title,
                metadata=metadata,
            )
            print(f"  created primer {title!r} (id {item_id})")

        print(f'Historical strategy ({HISTORICAL_STRATEGY.name}):')
        historical = (template_ids['plasmid'], category_ids['plasmid'])
        # Only the child (annotated) sequence saved: its history has both sequences, none with a database_id
        submit_historical_sequence(
            client,
            *historical,
            json.loads(HISTORICAL_STRATEGY.read_text()),
            HISTORICAL_CHILD_ID,
            HISTORICAL_CHILD_ONLY_TITLE,
        )
        # Parent saved first, then the child: the child is linked to the parent, and in its history the
        # parent has a database_id
        strategy = json.loads(HISTORICAL_STRATEGY.read_text())
        submit_historical_sequence(client, *historical, strategy, HISTORICAL_PARENT_ID, HISTORICAL_PARENT_TITLE)
        submit_historical_sequence(client, *historical, strategy, HISTORICAL_CHILD_ID, HISTORICAL_CHILD_TITLE)

    print('Done')


if __name__ == '__main__':
    try:
        main()
    except (ELabFTWError, httpx.HTTPError) as e:
        sys.exit(f"Error: {e}")
