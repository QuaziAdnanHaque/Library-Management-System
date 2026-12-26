import logging
import signal
import time
from pathlib import Path

from django.conf import settings
from django.core.management import call_command, get_commands
from django.core.management.base import BaseCommand
from django.db import close_old_connections

logger = logging.getLogger(__name__)

HEARTBEAT_PATH = Path("/tmp/scheduler.heartbeat")


class Command(BaseCommand):
    help = "Run periodic scheduled tasks (reservation hold expiry) with signal-safe shutdown."

    def handle(self, *args, **options) -> None:
        interval = max(10, int(getattr(settings, "SCHEDULER_INTERVAL_SECONDS", 60)))
        running = True

        def _stop(signum, frame):
            nonlocal running
            logger.info("Received signal %s; shutting down scheduler gracefully.", signum)
            running = False

        signal.signal(signal.SIGTERM, _stop)
        signal.signal(signal.SIGINT, _stop)

        logger.info("Scheduler started (interval=%ss).", interval)
        while running:
            close_old_connections()
            try:
                if "expire_reservations" in get_commands():
                    call_command("expire_reservations")
                HEARTBEAT_PATH.write_text(str(int(time.time())), encoding="utf-8")
            except Exception:
                logger.exception("Scheduled job iteration failed.")
            finally:
                close_old_connections()

            for _ in range(interval):
                if not running:
                    break
                time.sleep(1)

        logger.info("Scheduler stopped.")
