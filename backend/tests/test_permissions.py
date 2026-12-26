import pytest
from django.urls import reverse
from rest_framework import status

from apps.settings_app.models import LibrarySettings


@pytest.mark.django_db
class TestPermissionsAndSettings:
    def test_me_requires_authentication(self, api_client):
        resp = api_client.get(reverse("v1:auth-me"))
        assert resp.status_code == status.HTTP_401_UNAUTHORIZED
        assert resp.data["error"]["code"] == "not_authenticated"

    def test_public_settings_requires_authentication(self, api_client, member_client):
        anon = api_client.get(reverse("v1:public-settings"))
        assert anon.status_code == status.HTTP_401_UNAUTHORIZED

        authed = member_client.get(reverse("v1:public-settings"))
        assert authed.status_code == status.HTTP_200_OK
        assert authed.data["loan_days"] == 14
        assert authed.data["max_active_loans"] == 3
        assert authed.data["max_renewals"] == 1
        assert authed.data["reservation_hold_hours"] == 48
        assert authed.data["currency"] == "USD"

    def test_library_settings_is_singleton(self):
        cfg1 = LibrarySettings.load()
        cfg1.loan_days = 21
        cfg1.save()

        cfg2 = LibrarySettings(loan_days=7)
        cfg2.save()

        assert LibrarySettings.objects.count() == 1
        assert LibrarySettings.load().loan_days == 7

    def test_session_auth_not_accepted_on_api(self, admin_user):
        from rest_framework.test import APIClient

        client = APIClient()
        client.force_login(admin_user)
        # API uses JWTAuthentication only, so Django session cookie must not authenticate /api/v1/
        resp = client.get(reverse("v1:auth-me"))
        assert resp.status_code == status.HTTP_401_UNAUTHORIZED

    def test_swagger_and_schema_available(self, api_client):
        assert api_client.get(reverse("schema")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("swagger-ui")).status_code == status.HTTP_200_OK
