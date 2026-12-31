# Cluster-related utilities and functions for managing namespaces

from kubernetes.client import CoreV1Api, V1Namespace

REQUESTER_ANNOTATION = 'openshift.io/requester'
IGNORE_LABEL = 'sis-ns-manager/sync-ignore'
STUDENT_REQUESTER = "system:serviceaccount:sis-ns-manager-student-prod:manager"

# Get all student namespaces, i.e. ones requested by the student provisioner
def get_student_namespaces(v1: CoreV1Api) -> list[V1Namespace]:
    namespaces = v1.list_namespace().items
    student_namespaces = [
        ns for ns in namespaces
        if (
            ns.metadata.annotations and
            ns.metadata.annotations.get(REQUESTER_ANNOTATION) == STUDENT_REQUESTER and
            not ns.metadata.labels.get(IGNORE_LABEL) == "true"
        )
    ]
    return student_namespaces
