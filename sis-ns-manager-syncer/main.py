# Due to no guarantee that the database and the OKD cluster are always in sync,
# this syncer ensures that the state of the OKD cluster is reflected accurately in the database.
import os

from db.connection import create_session_factory
from db.service import get_tracked_namespaces

def main() -> None:
    database_url = os.environ["COURSES_DB_URL"]
    cluster = os.environ["CLUSTER_NAME"]

    if not database_url or not cluster:
        raise ValueError("Both COURSES_DB_URL and CLUSTER_NAME environment variables must be set.")

    engine, session_factory = create_session_factory(database_url)
    try:
        with session_factory() as session:
            tracked_namespaces = get_tracked_namespaces(session, cluster)

        print(f"Found {len(tracked_namespaces)} tracked namespaces.")
    finally:
        engine.dispose()

if __name__ == "__main__":
    main()
