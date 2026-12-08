# processing_service.py
import os
import gc
import time
import logging
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from django.conf import settings
from api.models.subjects import Subject
from api.models.orders import Order
from api.models.processing_attempt import ProcessingAttempt
from api.models.uploaded_photo import UploadedPhoto
from api.services.id_engine import process_linked_subject_photo, process_single_photo
import ctypes

def trim_memory():
    gc.collect()
    try:
        libc = ctypes.CDLL('libc.so.6')
        libc.malloc_trim(0)
    except Exception:
        pass

BATCH_SIZE = 25  # pause briefly every N subjects to let memory settle

logger = logging.getLogger(__name__)


def _send_order_event(order_id, message):
    try:
        channel_layer = get_channel_layer()
        if channel_layer is None:
            return
        async_to_sync(channel_layer.group_send)(
            f"order_{order_id}",
            {"type": "post_update", "message": message},
        )
    except Exception:
        logger.exception("Could not broadcast update for order %s", order_id)


def broadcast_status(order_id, status, extra=None):
    message = {"action": "status_update", "id": order_id, "status": status}
    if extra:
        message.update(extra)
    _send_order_event(order_id, message)

def broadcast_stage(order_id, stage_key):
    """Broadcast the current AI pipeline stage for a given order."""
    _send_order_event(order_id, {
        "action": "stage_update",
        "stage": stage_key,
    })


def _wait_for_processing_resume(order_id):
    """Keep the existing worker alive while paused, then continue from its current photo."""
    while True:
        state = Order.objects.filter(id=order_id).values('status', 'processing_paused').first()
        if not state or state['status'] != Order.Status.PROCESSING:
            return False
        if not state['processing_paused']:
            return True
        time.sleep(0.5)


def start_processing_queue(order_id):
    try:
        order = Order.objects.get(id=order_id)
        broadcast_status(order_id, "PROCESSING")

        try:
            uploaded_urls = list(
                UploadedPhoto.objects.filter(order_id=order_id)
                .order_by("uploaded_at", "id")
                .values_list("url", flat=True)
            )

            already_linked_urls = set(
                Subject.objects.filter(
                    order_id=order_id,
                    original_photo_url__isnull=False,
                )
                .exclude(original_photo_url="")
                .values_list("original_photo_url", flat=True)
            )

            already_linked_urls.update(
                ProcessingAttempt.objects.filter(
                    order_id=order_id,
                    subject__isnull=True,
                    outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
                    fail_reason__in=("no_qr", "qr_not_found", "error"),
                )
                .exclude(source_photo_url="")
                .values_list("source_photo_url", flat=True)
            )

            manually_linked_subjects = list(
                Subject.objects.filter(
                    order_id=order_id,
                    photo_status=Subject.PhotoStatus.PENDING,
                    original_photo_url__isnull=False,
                )
                .exclude(original_photo_url="")
                .values_list("id", "original_photo_url")
            )

            # Bulk uploads need QR matching. Photos already linked to a subject
            # bypass QR matching and must retain that subject association.
            work_by_url = {
                url: (url, None)
                for url in uploaded_urls
                if url and url not in already_linked_urls
            }
            for subject_id, url in manually_linked_subjects:
                if url:
                    work_by_url[url] = (url, subject_id)

            image_files = list(work_by_url.values())

            print(f"Total photos queued for order {order_id}: {len(image_files)}")

        except Exception as e:
            print(f"Could not build photo list for order {order_id}: {e}")
            Order.objects.filter(id=order_id).update(
                status="FAILED",
                processing_paused=False,
            )
            broadcast_status(order_id, "FAILED", {"error": str(e)})
            return

        if not image_files:
            prior_photo_urls = set(
                UploadedPhoto.objects.filter(order_id=order_id)
                .exclude(url="")
                .values_list("url", flat=True)
            )
            prior_photo_urls.update(
                Subject.objects.filter(order_id=order_id)
                .exclude(original_photo_url="")
                .exclude(original_photo_url__isnull=True)
                .values_list("original_photo_url", flat=True)
            )
            prior_photo_urls.update(
                ProcessingAttempt.objects.filter(order_id=order_id)
                .exclude(source_photo_url="")
                .values_list("source_photo_url", flat=True)
            )

            if prior_photo_urls:
                processed = Subject.objects.filter(
                    order_id=order_id,
                    photo_status=Subject.PhotoStatus.PROCESSED,
                ).count()
                subject_review_count = Subject.objects.filter(
                    order_id=order_id,
                    photo_status=Subject.PhotoStatus.MANUAL_REVIEW,
                ).exclude(fail_reason="no_layout").count()
                orphan_review_urls = set(
                    ProcessingAttempt.objects.filter(
                        order_id=order_id,
                        subject__isnull=True,
                        outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
                        fail_reason__in=("no_qr", "qr_not_found", "error"),
                    )
                    .exclude(source_photo_url="")
                    .values_list("source_photo_url", flat=True)
                )
                manual_review = subject_review_count + len(orphan_review_urls)
                Order.objects.filter(id=order_id).update(
                    status=Order.Status.PROOFING,
                    processing_paused=False,
                )
                broadcast_status(order_id, Order.Status.PROOFING, {
                    "processed": processed,
                    "manual_review": manual_review,
                    "total": len(prior_photo_urls),
                })
                logger.info(
                    "No new photos to process for order %s; keeping it in PROOFING",
                    order_id,
                )
                return

            print(f"No photos found for order {order_id}")
            Order.objects.filter(id=order_id).update(
                status=Order.Status.FAILED,
                processing_paused=False,
            )
            broadcast_status(order_id, Order.Status.FAILED, {"error": "No photos found"})
            return

        total = len(image_files)
        processed = 0
        manual_review = 0

        for i, (url, linked_subject_id) in enumerate(image_files):
            if not _wait_for_processing_resume(order_id):
                logger.info("Processing for order %s stopped after its state changed", order_id)
                return
            print(f"AI Engine working on: {url}")

            try: 
                if linked_subject_id is not None:
                    linked_subject = Subject.objects.select_related("order").get(
                        id=linked_subject_id,
                        order_id=order_id,
                    )
                    _, photo_result = process_linked_subject_photo(linked_subject)
                else:
                    _, photo_result = process_single_photo(url, order_id)

                if photo_result == 'manual_review':
                    manual_review += 1
                else: 
                    processed += 1
            except Exception as e:
                print(f"Error processing {url}: {str(e)}")
                manual_review += 1
            finally:
                trim_memory()

            # Brief pause every BATCH_SIZE subjects so the OS can reclaim
            # memory pages — prevents OOM on memory-constrained servers.
            if (i + 1) % BATCH_SIZE == 0:
                time.sleep(1)

            broadcast_status(order_id, "PROCESSING", {
                "action": "progress_update",
                "processed": processed,
                "manual_review": manual_review,
                "total": total
            })

        if not _wait_for_processing_resume(order_id):
            logger.info("Processing for order %s stopped before completion", order_id)
            return
        completed = Order.objects.filter(id=order_id, status=Order.Status.PROCESSING).update(
            status=Order.Status.PROOFING,
            processing_paused=False,
        )
        if not completed:
            return

        broadcast_status(order_id, "PROOFING", {
            "processed": processed,
            "manual_review": manual_review,
            "total": total
        })
        print(f"Order {order_id} processing complete.")
        
    except Exception as e:
        print(f"Error in Processing Queue: {str(e)}")
        Order.objects.filter(id=order_id).update(status="FAILED", processing_paused=False)
        broadcast_status(order_id, "FAILED", {"error": str(e)})
