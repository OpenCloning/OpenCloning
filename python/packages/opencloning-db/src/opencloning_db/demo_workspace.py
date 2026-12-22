"""Content of the workspace that each guest gets on a public demo instance (guest mode).

To change it, replace the OpenCloning JSON files in ``demo_data/``.
"""

from functools import cache
from pathlib import Path

from opencloning_linkml.datamodel.models import CloningStrategy
from sqlalchemy.orm import Session

from opencloning_db.context import WriteContext
from opencloning_db.db import cloning_strategy_to_db
from opencloning_db.init_db import read_cloning_strategies

DEMO_DATA_DIR = Path(__file__).resolve().parent / 'demo_data'


@cache
def load_demo_strategies(data_dir: Path) -> list[CloningStrategy]:
    """The cloning strategies in *data_dir*, without the database ids that files exported from OpenCloningDB have
    (they are ids of the instance they come from, and cloning_strategy_to_db would look them up in this one)."""
    strategies = [strategy for _, strategy in read_cloning_strategies(data_dir)]
    for strategy in strategies:
        for entity in [*strategy.sources, *(strategy.primers or [])]:
            entity.database_id = None
    return strategies


def populate_demo_workspace(session: Session, ctx: WriteContext) -> None:
    """Add the cloning strategies in ``demo_data/`` to the workspace of *ctx*."""
    for strategy in load_demo_strategies(DEMO_DATA_DIR):
        cloning_strategy_to_db(strategy, session, ctx=ctx)
