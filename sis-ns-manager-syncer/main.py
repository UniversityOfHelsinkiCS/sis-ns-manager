# Due to no guarantee that the database and the OKD cluster are always in sync,
# this syncer ensures that the state of the OKD cluster is reflected accurately in the database.

from kubernetes import client, config
