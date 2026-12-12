"""Content of the workspace that each guest gets on a public demo instance (guest mode).

To change it, replace the OpenCloning JSON files in ``demo_data/``.
"""

from pathlib import Path

from sqlalchemy.orm import Session

from opencloning_db.context import WriteContext
from opencloning_db.db import cloning_strategy_to_db
from opencloning_db.init_db import read_cloning_strategies

DEMO_DATA_DIR = Path(__file__).resolve().parent / 'demo_data'


def populate_demo_workspace(session: Session, ctx: WriteContext) -> None:
    """Add the cloning strategies in ``demo_data/`` to the workspace of *ctx*."""
    for _, cloning_strategy in read_cloning_strategies(DEMO_DATA_DIR):
        cloning_strategy_to_db(cloning_strategy, session, ctx=ctx)
