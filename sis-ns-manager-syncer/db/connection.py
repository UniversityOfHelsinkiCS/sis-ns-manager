from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

def create_session_factory(database_url: str):
    url = make_url(database_url)

    if url.drivername not in ("postgres", "postgresql", "postgresql+psycopg"):
        raise ValueError(f"Expected a PostgreSQL database URL, got {url.drivername}")

    url = url.set(drivername="postgresql+psycopg")
    engine = create_engine(url)
    return engine, sessionmaker(bind=engine)
