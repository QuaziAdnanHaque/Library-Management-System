from rest_framework.routers import DefaultRouter

from apps.donations.views import BookDonationViewSet

router = DefaultRouter()
router.register("donations", BookDonationViewSet, basename="donation")

urlpatterns = router.urls
