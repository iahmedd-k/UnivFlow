"""Remove personal planner tables.

Revision ID: m10_remove_personal_planner
Revises: m9_personal_planner
"""

from alembic import op
import sqlalchemy as sa


revision = "m10_remove_personal_planner"
down_revision = "m9_personal_planner"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    for table_name in (
        "planner_profiles",
        "planner_bills",
        "planner_expenses",
        "planner_tasks",
        "planner_goals",
    ):
        if table_name in tables:
            op.drop_table(table_name)

    if sa.inspect(bind).has_table("settings"):
        op.execute(
            sa.text(
                "DELETE FROM settings "
                "WHERE key LIKE 'planner:%'"
            )
        )


def downgrade():
    from alembic.versions.m9_personal_planner import upgrade as create_planner_tables

    create_planner_tables()
