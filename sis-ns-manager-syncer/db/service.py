from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from db.models import SelfServiceCourse, TrackedNamespace

@dataclass(frozen=True)
class TrackedNamespaceInfo:
    id: int
    name: str
    database_requested: bool
    course_end_date: datetime

def get_tracked_namespaces(
        session: Session,
        cluster: str,
) -> list[TrackedNamespaceInfo]:
    """
    Get tracked namespaces for a given cluster.

    Parameters:
        session (Session): The SQLAlchemy session to use for the query.
        cluster (str): The cluster name to filter tracked namespaces by.

    Returns:
        list[TrackedNamespaceInfo]: A list of tracked namespace information objects.
    """
    stmt = (
        select(
            TrackedNamespace.id,
            TrackedNamespace.namespace_name,
            TrackedNamespace.database_requested,
            SelfServiceCourse.end_date
        )
        .join(TrackedNamespace.self_service_course)
        .where(
            TrackedNamespace.cluster == cluster,
            TrackedNamespace.demo_only.is_(False),
            SelfServiceCourse.cluster == cluster,
            SelfServiceCourse.demo_only.is_(False)
        )
    )

    return [
        TrackedNamespaceInfo(
            id=row.id,
            name=row.namespace_name,
            database_requested=row.database_requested,
            course_end_date=row.end_date
        )
        for row in session.execute(stmt)
    ]
