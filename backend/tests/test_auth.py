from datetime import timedelta

import pytest
from django.conf import settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole
from tests.factories import MemberFactory


@pytest.mark.django_db
class TestAuthentication:
    def test_health_check(self, api_client):
        response = api_client.get(reverse("v1:health-check"))
        assert response.status_code == status.HTTP_200_OK
        assert response.data == {"status": "ok", "database": "ok"}

    def test_register_always_assigns_member_role_and_returns_tokens(self, api_client):
        payload = {
            "email": "NewMember@Example.com",
            "password": "SafePassword2026!",
            "first_name": "Ada",
            "last_name": "Lovelace",
            "phone": "555-0100",
            # Attempt privilege escalation
            "role": "admin",
            "is_staff": True,
            "is_superuser": True,
        }
        response = api_client.post(reverse("v1:auth-register"), payload, format="json")
        assert response.status_code == status.HTTP_201_CREATED
        assert "access" in response.data
        assert "refresh" in response.data
        assert response.data["user"]["email"] == "newmember@example.com"
        assert response.data["user"]["role"] == UserRole.MEMBER
        assert response.data["user"]["membership_number"].startswith("MEM-")

        user = User.objects.get(email="newmember@example.com")
        assert user.role == UserRole.MEMBER
        assert user.is_staff is False
        assert user.is_superuser is False

    def test_register_duplicate_email_returns_consistent_error(self, api_client, member):
        response = api_client.post(
            reverse("v1:auth-register"),
            {
                "email": member.email.upper(),
                "password": "SafePassword2026!",
                "first_name": "Dup",
                "last_name": "User",
            },
            format="json",
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert response.data["error"]["code"] == "email_already_exists"

    def test_login_and_me_endpoint(self, api_client, member):
        response = api_client.post(
            reverse("v1:auth-login"),
            {"email": member.email, "password": "StrongPass123!"},
            format="json",
        )
        assert response.status_code == status.HTTP_200_OK
        access = response.data["access"]
        assert "refresh" in response.data
        assert response.data["user"]["email"] == member.email

        api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        me_resp = api_client.get(reverse("v1:auth-me"))
        assert me_resp.status_code == status.HTTP_200_OK
        assert me_resp.data["id"] == member.id
        assert me_resp.data["role"] == UserRole.MEMBER

    def test_login_wrong_password_returns_consistent_401(self, api_client, member):
        response = api_client.post(
            reverse("v1:auth-login"),
            {"email": member.email, "password": "WrongPassword!"},
            format="json",
        )
        assert response.status_code == status.HTTP_401_UNAUTHORIZED
        assert "error" in response.data
        assert set(response.data["error"].keys()) == {"code", "message", "details"}

    def test_token_lifetimes_configured(self):
        assert settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"] == timedelta(minutes=10)
        assert settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"] == timedelta(days=1)
        assert settings.SIMPLE_JWT["ROTATE_REFRESH_TOKENS"] is True
        assert settings.SIMPLE_JWT["BLACKLIST_AFTER_ROTATION"] is True

    def test_refresh_rotates_and_blacklists_previous_token(self, api_client, member):
        login_resp = api_client.post(
            reverse("v1:auth-login"),
            {"email": member.email, "password": "StrongPass123!"},
            format="json",
        )
        old_refresh = login_resp.data["refresh"]

        refresh_resp = api_client.post(
            reverse("v1:auth-refresh"),
            {"refresh": old_refresh},
            format="json",
        )
        assert refresh_resp.status_code == status.HTTP_200_OK
        new_refresh = refresh_resp.data["refresh"]
        assert new_refresh != old_refresh
        assert "access" in refresh_resp.data

        # Reusing old refresh token must fail because it is blacklisted
        reuse_resp = api_client.post(
            reverse("v1:auth-refresh"),
            {"refresh": old_refresh},
            format="json",
        )
        assert reuse_resp.status_code == status.HTTP_401_UNAUTHORIZED

    def test_logout_blacklists_refresh_token(self, api_client, member):
        login_resp = api_client.post(
            reverse("v1:auth-login"),
            {"email": member.email, "password": "StrongPass123!"},
            format="json",
        )
        refresh = login_resp.data["refresh"]

        logout_resp = api_client.post(
            reverse("v1:auth-logout"),
            {"refresh": refresh},
            format="json",
        )
        assert logout_resp.status_code == status.HTTP_200_OK

        # Refreshing with logged-out token must fail
        refresh_resp = api_client.post(
            reverse("v1:auth-refresh"),
            {"refresh": refresh},
            format="json",
        )
        assert refresh_resp.status_code == status.HTTP_401_UNAUTHORIZED

        # Double logout fails cleanly with consistent error format
        logout_again = api_client.post(
            reverse("v1:auth-logout"),
            {"refresh": refresh},
            format="json",
        )
        assert logout_again.status_code == status.HTTP_400_BAD_REQUEST
        assert logout_again.data["error"]["code"] == "invalid_refresh_token"

    def test_login_rate_limiting(self, api_client, member):
        for _ in range(10):
            resp = api_client.post(
                reverse("v1:auth-login"),
                {"email": member.email, "password": "WrongPassword!"},
                format="json",
            )
            assert resp.status_code == status.HTTP_401_UNAUTHORIZED

        blocked = api_client.post(
            reverse("v1:auth-login"),
            {"email": member.email, "password": "WrongPassword!"},
            format="json",
        )
        assert blocked.status_code == status.HTTP_429_TOO_MANY_REQUESTS
        assert blocked.data["error"]["code"] == "rate_limit_exceeded"

    def test_register_rate_limiting(self, api_client):
        for i in range(5):
            resp = api_client.post(
                reverse("v1:auth-register"),
                {
                    "email": f"rate{i}@example.com",
                    "password": "SafePassword2026!",
                    "first_name": "Rate",
                    "last_name": "Test",
                },
                format="json",
            )
            assert resp.status_code == status.HTTP_201_CREATED

        blocked = api_client.post(
            reverse("v1:auth-register"),
            {
                "email": "rate-blocked@example.com",
                "password": "SafePassword2026!",
                "first_name": "Rate",
                "last_name": "Blocked",
            },
            format="json",
        )
        assert blocked.status_code == status.HTTP_429_TOO_MANY_REQUESTS
        assert blocked.data["error"]["code"] == "rate_limit_exceeded"

    def test_django_admin_keeps_session_auth_and_csrf(self, admin_user, member):
        from django.test import Client

        csrf_client = Client(enforce_csrf_checks=True)
        # GET login page returns CSRF cookie and 200
        login_page = csrf_client.get("/admin/login/")
        assert login_page.status_code == 200
        assert "csrftoken" in login_page.cookies

        # POST without CSRF token is rejected with 403
        no_csrf = csrf_client.post(
            "/admin/login/",
            {"username": admin_user.email, "password": "StrongPass123!"},
        )
        assert no_csrf.status_code == 403

        # Regular session login works for admin
        session_client = Client()
        assert session_client.force_login(admin_user) is None
        assert session_client.get("/admin/").status_code == 200

        # Non-staff member cannot access Django Admin
        member_session = Client()
        member_session.force_login(member)
        assert member_session.get("/admin/").status_code == 302
