import pytest
from django.contrib.auth import get_user_model
from rest_framework import status

from apps.accounts.models import LibrarianApplication, LibrarianApplicationStatus, UserRole

User = get_user_model()

APPLICATIONS_URL = "/api/v1/auth/librarian-applications/"
LOGIN_URL = "/api/v1/auth/login/"


def _payload(**overrides):
    data = {
        "email": "new.librarian@athenaeum.local",
        "password": "StrongPassword!2026",
        "first_name": "Clara",
        "last_name": "Barton",
        "phone": "555-0142",
        "reason": "I have five years of cataloguing experience.",
    }
    data.update(overrides)
    return data


@pytest.mark.django_db
def test_submit_librarian_application_creates_pending_without_user(api_client):
    resp = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    assert resp.status_code == status.HTTP_201_CREATED
    body = resp.json()
    assert body["email"] == "new.librarian@athenaeum.local"
    assert body["status"] == LibrarianApplicationStatus.PENDING
    assert "password" not in body
    assert "password_hash" not in body

    app = LibrarianApplication.objects.get(pk=body["id"])
    assert app.password_hash != "StrongPassword!2026"
    assert app.password_hash.startswith("pbkdf2_") or app.password_hash.startswith("md5$")
    assert not User.objects.filter(email="new.librarian@athenaeum.local").exists()

    # Cannot log in before admin approval
    login_resp = api_client.post(
        LOGIN_URL,
        {"email": "new.librarian@athenaeum.local", "password": "StrongPassword!2026"},
        format="json",
    )
    assert login_resp.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
def test_duplicate_pending_or_existing_user_email_returns_409(api_client, member):
    first = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    assert first.status_code == status.HTTP_201_CREATED

    dup_pending = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    assert dup_pending.status_code == status.HTTP_409_CONFLICT

    existing_user = api_client.post(
        APPLICATIONS_URL,
        _payload(email=member.email),
        format="json",
    )
    assert existing_user.status_code == status.HTTP_409_CONFLICT


@pytest.mark.django_db
def test_submit_ignores_invalid_bearer_header(api_client):
    api_client.credentials(HTTP_AUTHORIZATION="Bearer invalid.token.here")
    resp = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    assert resp.status_code == status.HTTP_201_CREATED


@pytest.mark.django_db
def test_only_admin_can_list_approve_or_reject(api_client, member, librarian):
    create_resp = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    app_id = create_resp.json()["id"]

    # Unauthenticated
    assert api_client.get(APPLICATIONS_URL).status_code == status.HTTP_401_UNAUTHORIZED
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/approve/", {}, format="json").status_code == status.HTTP_401_UNAUTHORIZED
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/reject/", {}, format="json").status_code == status.HTTP_401_UNAUTHORIZED

    # Member
    api_client.force_authenticate(user=member)
    assert api_client.get(APPLICATIONS_URL).status_code == status.HTTP_403_FORBIDDEN
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/approve/", {}, format="json").status_code == status.HTTP_403_FORBIDDEN
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/reject/", {}, format="json").status_code == status.HTTP_403_FORBIDDEN

    # Librarian
    api_client.force_authenticate(user=librarian)
    assert api_client.get(APPLICATIONS_URL).status_code == status.HTTP_403_FORBIDDEN
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/approve/", {}, format="json").status_code == status.HTTP_403_FORBIDDEN
    assert api_client.post(f"{APPLICATIONS_URL}{app_id}/reject/", {}, format="json").status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_admin_approve_creates_active_librarian_who_can_login(api_client, admin_user):
    create_resp = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    assert create_resp.status_code == status.HTTP_201_CREATED
    app_id = create_resp.json()["id"]

    api_client.force_authenticate(user=admin_user)
    list_resp = api_client.get(f"{APPLICATIONS_URL}?status=pending")
    assert list_resp.status_code == status.HTTP_200_OK
    assert list_resp.json()["count"] == 1

    approve_resp = api_client.post(
        f"{APPLICATIONS_URL}{app_id}/approve/",
        {"review_notes": "Welcome aboard."},
        format="json",
    )
    assert approve_resp.status_code == status.HTTP_200_OK
    approved = approve_resp.json()
    assert approved["status"] == LibrarianApplicationStatus.APPROVED
    assert approved["review_notes"] == "Welcome aboard."
    assert approved["created_user"] is not None

    # Double approve fails with 409
    double_resp = api_client.post(f"{APPLICATIONS_URL}{app_id}/approve/", {}, format="json")
    assert double_resp.status_code == status.HTTP_409_CONFLICT

    user = User.objects.get(email="new.librarian@athenaeum.local")
    assert user.role == UserRole.LIBRARIAN
    assert user.is_active is True
    assert user.is_staff is False
    assert user.is_superuser is False

    # Newly approved librarian can log in with the chosen password
    api_client.force_authenticate(user=None)
    login_resp = api_client.post(
        LOGIN_URL,
        {"email": "new.librarian@athenaeum.local", "password": "StrongPassword!2026"},
        format="json",
    )
    assert login_resp.status_code == status.HTTP_200_OK
    assert login_resp.json()["user"]["role"] == UserRole.LIBRARIAN


@pytest.mark.django_db
def test_admin_reject_allows_reapply_and_blocks_approve(api_client, admin_user):
    create_resp = api_client.post(APPLICATIONS_URL, _payload(), format="json")
    app_id = create_resp.json()["id"]

    api_client.force_authenticate(user=admin_user)
    reject_resp = api_client.post(
        f"{APPLICATIONS_URL}{app_id}/reject/",
        {"review_notes": "Please include your branch ID."},
        format="json",
    )
    assert reject_resp.status_code == status.HTTP_200_OK
    assert reject_resp.json()["status"] == LibrarianApplicationStatus.REJECTED
    assert not User.objects.filter(email="new.librarian@athenaeum.local").exists()

    # Cannot approve after rejection
    approve_resp = api_client.post(f"{APPLICATIONS_URL}{app_id}/approve/", {}, format="json")
    assert approve_resp.status_code == status.HTTP_409_CONFLICT

    # Applicant can re-apply with the same email
    api_client.force_authenticate(user=None)
    reapply_resp = api_client.post(
        APPLICATIONS_URL,
        _payload(reason="Branch ID 12345"),
        format="json",
    )
    assert reapply_resp.status_code == status.HTTP_201_CREATED
    assert reapply_resp.json()["id"] != app_id


@pytest.mark.django_db
def test_librarian_application_rate_limit(api_client):
    statuses = []
    for i in range(6):
        resp = api_client.post(
            APPLICATIONS_URL,
            _payload(email=f"applicant{i}@athenaeum.local"),
            format="json",
        )
        statuses.append(resp.status_code)
    assert statuses[:5] == [status.HTTP_201_CREATED] * 5
    assert statuses[5] == status.HTTP_429_TOO_MANY_REQUESTS
