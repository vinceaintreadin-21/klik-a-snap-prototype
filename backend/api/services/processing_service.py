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
from api.services.id_engine import process_single_photo
import cloudinary.api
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
            image_files = []
            next_cursor = None
            while True:
                result = cloudinary.api.resources(
                    type='upload',
                    prefix=f'student_photos/order_{order_id}/',
                    max_results=500,
                    next_cursor=next_cursor
                )
                # Exclude manually-linked photos (uploaded to the /manual/ subfolder).
                # Those are processed via original_photo_url on the student record,
                # not as part of the bulk Cloudinary scan. Including them causes
                # students to be processed twice, inflating the count.
                image_files.extend([
                    r['secure_url'] for r in result.get('resources', [])
                    if '/manual/' not in r.get('public_id', '')
                ])
                next_cursor = result.get('next_cursor')
                if not next_cursor:
                    break
            print(f"Total images fetched for order {order_id}: {len(image_files)}")
        
        except Exception as e:
            print(f"Cloudinary fetch failed: {str(e)}")
            Order.objects.filter(id=order_id).update(status="FAILED", processing_paused=False)
            broadcast_status(order_id, "FAILED", {"error": str(e)})
            return
        
        already_linked_urls = set(
            Subject.objects.filter(
                order_id=order_id, 
                original_photo_url__isnull=False
            ).exclude(original_photo_url='')
            .values_list('original_photo_url', flat=True)
        )
        already_linked_urls.update(
            ProcessingAttempt.objects.filter(
                order_id=order_id,
                subject__isnull=True,
                outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
                fail_reason__in=('no_qr', 'qr_not_found', 'error'),
            ).exclude(source_photo_url='').values_list('source_photo_url', flat=True)
        )

        image_files = [url for url in image_files if url not in already_linked_urls]

        manually_linked_urls = list(
            Subject.objects.filter(
                order_id=order_id,
                photo_status=Subject.PhotoStatus.PENDING,
                original_photo_url__isnull=False
            ).exclude(original_photo_url='')
            .exclude(original_photo_url__contains='/manual/')
            .values_list('original_photo_url', flat=True)
        )
        if manually_linked_urls:
            print(f"Found {len(manually_linked_urls)} manually linked photo(s) to process")
            image_files.extend(manually_linked_urls)

        if not image_files:
            print(f"No photos found in Cloudinary for order {order_id}")
            Order.objects.filter(id=order_id).update(status="FAILED", processing_paused=False)
            broadcast_status(order_id, "FAILED", {"error": "No photos found"})
            return

        # Also process students who were manually linked (original_photo_url set, still PENDING).
        # These were uploaded to /manual/ and excluded from the Cloudinary scan above.

        total = len(image_files)
        processed = 0
        manual_review = 0

        for i, url in enumerate(image_files):
            if not _wait_for_processing_resume(order_id):
                logger.info("Processing for order %s stopped after its state changed", order_id)
                return
            print(f"AI Engine working on: {url}")

            try: 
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
