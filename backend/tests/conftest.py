import pytest
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from tests.factories import AdminFactory, LibrarianFactory, MemberFactory


@pytest.fixture(autouse=True)
def clear_cache(request):
    from django.conf import settings

    is_db_cache = "db.DatabaseCache" in settings.CACHES["default"]["BACKEND"]
    has_db = (
        request.node.get_closest_marker("django_db") is not None
        or "db" in request.fixturenames
        or "transactional_db" in request.fixturenames
    )
    if not is_db_cache or has_db:
        cache.clear()
    yield
    if not is_db_cache or has_db:
        cache.clear()


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def member(db):
    return MemberFactory(email="member@library.test")


@pytest.fixture
def librarian(db):
    return LibrarianFactory(email="librarian@library.test")


@pytest.fixture
def admin_user(db):
    return AdminFactory(email="admin@library.test")


def _auth_client(user) -> APIClient:
    client = APIClient()
    refresh = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
    return client


@pytest.fixture
def member_client(member) -> APIClient:
    return _auth_client(member)


@pytest.fixture
def librarian_client(librarian) -> APIClient:
    return _auth_client(librarian)


@pytest.fixture
def admin_client(admin_user) -> APIClient:
    return _auth_client(admin_user)
