from django.core.management.base import BaseCommand

from apps.reservations.services import expire_ready_reservations


class Command(BaseCommand):
    help = "Expire ready reservation holds past hold_expires_at and pass copies to the next waiting member."

    def handle(self, *args, **options) -> None:
        stats = expire_ready_reservations()
        self.stdout.write(
            f"Expired {stats['expired']} hold(s): reassigned {stats['reassigned']}, released {stats['released']} to available."
        )
