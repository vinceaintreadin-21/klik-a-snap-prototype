import cv2
import numpy as np
import requests
import os
import logging
from django.conf import settings
from django.http import JsonResponse
from time import perf_counter
from django.db import DatabaseError
from io import BytesIO
from django.views.decorators.csrf import csrf_exempt
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from api.models.subjects import Subject      
from api.models.orders import Order
from api.models.processing_attempt import ProcessingAttempt

from PIL import Image, ImageDraw, ImageFont
import qrcode
import barcode
from barcode.writer import ImageWriter
import io

logger = logging.getLogger(__name__)

# ─────────────────────────────────────────────
# PRINT-SHEET CONSTANTS
# Matches physical CR80 card @ 300 DPI tiled 5-up
# ─────────────────────────────────────────────
CARDS_PER_ROW   = 5          # cards across one row
CARD_GAP_PX     = 10         # gap between cards (pixels)
PAGE_MARGIN_PX  = 30         # outer margin (pixels)
ROW_GAP_PX      = 20         # vertical gap between front and back rows


def manual_crop_photo(request, order_id, subject_id):
    """Manual crop endpoint — now uses Subject instead of Student."""
    try:
        subject = Subject.objects.get(id=subject_id, order_id=order_id)
    except Subject.DoesNotExist:
        return JsonResponse({'error': 'Subject record not found.'}, status=404)

    # 1. Coordinate Validation Extraction
    try:
        crop_x = int(float(request.POST.get('crop_x', 0)))
        crop_y = int(float(request.POST.get('crop_y', 0)))
        crop_w = int(float(request.POST.get('crop_width', 0)))
        crop_h = int(float(request.POST.get('crop_height', 0)))
    except (ValueError, TypeError):
        return JsonResponse({'error': 'Invalid pixel matrix coordinates.'}, status=400)

    if crop_w <= 0 or crop_h <= 0:
        return JsonResponse({'error': 'Crop selections must possess positive dimensions.'}, status=400)

    # 2. Layout check
    layouts = subject.order.layouts.all()
    if not layouts.exists():
        return JsonResponse({'error': 'This order configuration template lacks an assigned layout.'}, status=400)

    # 3. Source photo
    photo_url = subject.original_photo_url or (subject.photo.url if subject.photo else None)
    if not photo_url:
        return JsonResponse({'error': 'No original source photo link found attached to this record.'}, status=400)

    try:
        response = requests.get(photo_url, timeout=15)
        img_array = np.frombuffer(response.content, np.uint8)
        img = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
    except Exception as network_error:
        return JsonResponse({'error': f'Failed downloading source image asset: {network_error}'}, status=502)

    if img is None:
        return JsonResponse({'error': 'Failed to decode downloaded raw byte buffer array into matrix array.'}, status=400)

    # 4. Boundary-clamped crop
    h, w = img.shape[:2]
    x1 = max(0, min(crop_x, w))
    y1 = max(0, min(crop_y, h))
    x2 = max(0, min(crop_x + crop_w, w))
    y2 = max(0, min(crop_y + crop_h, h))

    cropped = img[y1:y2, x1:x2]
    if cropped.size == 0:
        return JsonResponse({'error': 'Calculated crop selection yields an empty image slice matrix.'}, status=400)

    # 5. Write crop to disk (dev) or keep in memory (prod)
    if not settings.DEBUG:
        _, buf = cv2.imencode('.jpg', cropped)
        cropped_input = buf.tobytes()
    else:
        out_dir = os.path.join(settings.MEDIA_ROOT, 'cropped_faces')
        os.makedirs(out_dir, exist_ok=True)
        out_filename = f"manual_crop_{subject.student_id}.jpg"
        out_path = os.path.join(out_dir, out_filename)
        cv2.imwrite(out_path, cropped)
        cropped_input = out_path

    # 6. Render & save
    try:
        outputs = {}
        for layout in layouts:
            output = _render_id_card(cropped_input, subject, layout)
            outputs[layout.side] = output

        subject.processed_photo      = outputs.get('FRONT') or list(outputs.values())[0]
        subject.processed_photo_back = outputs.get('BACK')
        subject.photo_status = Subject.PhotoStatus.PROCESSED
        subject.fail_reason  = ''
        subject.is_approved = False
        subject.operator_reviewed_at = None
        subject.save(update_fields=[
            'processed_photo', 'processed_photo_back', 'photo_status', 'fail_reason',
            'is_approved', 'operator_reviewed_at', 'updated_at',
        ])
        if subject.order.submitted_for_client_at:
            subject.order.submitted_for_client_at = None
            subject.order.save(update_fields=['submitted_for_client_at', 'updated_at'])

        processed_photo_url = (
            subject.processed_photo
            if not settings.DEBUG
            else f"{settings.MEDIA_URL.rstrip('/')}/{subject.processed_photo.lstrip('/')}"
        )

        return JsonResponse({
            'message': 'Manual slice crop synthesis processed successfully.',
            'processed_photo_url': processed_photo_url
        }, status=200)

    except Exception as runtime_error:
        return JsonResponse({'error': f'ID Card Rendering Crash context: {runtime_error}'}, status=500)

def process_single_photo(image_path, order_id):
    started = perf_counter()
    attempt = ProcessingAttempt(
        order_id=order_id,
        started_at=timezone.now(),
        outcome=ProcessingAttempt.Outcome.ERROR,
        fail_reason="unexpected_error",
        source_photo_url=image_path,
        stage="reading_photo",
        qr_detected=False,
        record_matched=False,
    )

    try:
        subject, outcome = _process_single_photo(
            image_path, order_id, attempt
        )
        attempt.subject = subject
        attempt.outcome = outcome
        if subject is not None:
            attempt.fail_reason = subject.fail_reason
        return subject, outcome
    except Exception:
        logger.exception("Photo processing failed for order %s", order_id)
        subject = attempt.subject
        if subject is not None:
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason = "error"
            subject.save(update_fields=["photo_status", "fail_reason"])
            attempt.fail_reason = "error"
            return subject, "manual_review"
        attempt.fail_reason = "error"
        attempt.outcome = ProcessingAttempt.Outcome.MANUAL_REVIEW
        return None, "manual_review"
    finally:
        attempt.elapsed_ms = round((perf_counter() - started) * 1000)
        attempt.finished_at = timezone.now()

        try:
            attempt.save()
        except DatabaseError:
            logger.exception(
                "Could not save photo processing metrics for order %s",
                order_id,
            )


def process_linked_subject_photo(subject):
    """Process a photo already assigned to a subject, without decoding its QR."""
    started = perf_counter()
    image_path = subject.original_photo_url
    attempt = ProcessingAttempt(
        order_id=subject.order_id,
        subject=subject,
        started_at=timezone.now(),
        outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
        fail_reason="unexpected_error",
        source_photo_url=image_path or "",
        stage="reading_photo",
        qr_detected=False,
        record_matched=True,
    )
    outcome = "manual_review"

    try:
        if not image_path:
            attempt.fail_reason = "error"
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason = "error"
            subject.save(update_fields=["photo_status", "fail_reason", "updated_at"])
            return subject, outcome

        response = requests.get(image_path, timeout=15)
        response.raise_for_status()
        image_array = np.frombuffer(response.content, np.uint8)
        image = cv2.imdecode(image_array, cv2.IMREAD_COLOR)
        if image is None:
            attempt.fail_reason = "error"
            attempt.source_photo_corrupt = True
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason = "error"
            subject.save(update_fields=["photo_status", "fail_reason", "updated_at"])
            return subject, outcome

        attempt.stage = "detecting_face"
        cropped_path, face_found, detector, confidence = _crop_face(
            subject.order_id, image, image_path
        )
        attempt.detector = detector
        attempt.face_confidence = confidence
        if not cropped_path or not face_found:
            attempt.fail_reason = "no_face"
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason = "no_face"
            subject.save(update_fields=["photo_status", "fail_reason", "updated_at"])
            return subject, outcome

        layouts = subject.order.layouts.all()
        if not layouts.exists():
            attempt.stage = "checking_layout"
            attempt.fail_reason = "no_layout"
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason = "no_layout"
            subject.save(update_fields=["photo_status", "fail_reason", "updated_at"])
            return subject, outcome

        attempt.stage = "rendering_id"
        outputs = {}
        for layout in layouts:
            outputs[layout.side] = _render_id_card(cropped_path, subject, layout)

        subject.processed_photo = outputs.get("FRONT") or list(outputs.values())[0]
        subject.processed_photo_back = outputs.get("BACK")
        subject.photo_status = Subject.PhotoStatus.PROCESSED
        subject.fail_reason = ""
        subject.is_approved = False
        subject.operator_reviewed_at = None
        subject.save(update_fields=[
            "processed_photo", "processed_photo_back", "photo_status",
            "fail_reason", "is_approved", "operator_reviewed_at", "updated_at",
        ])
        attempt.outcome = ProcessingAttempt.Outcome.PROCESSED
        attempt.fail_reason = ""
        outcome = "processed"
        return subject, outcome
    except Exception:
        logger.exception("Linked photo processing failed for subject %s", subject.pk)
        attempt.fail_reason = "error"
        subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
        subject.fail_reason = "error"
        subject.save(update_fields=["photo_status", "fail_reason", "updated_at"])
        return subject, outcome
    finally:
        attempt.elapsed_ms = round((perf_counter() - started) * 1000)
        attempt.finished_at = timezone.now()
        try:
            attempt.save()
        except DatabaseError:
            logger.exception(
                "Could not save linked photo processing metrics for subject %s",
                subject.pk,
            )

def _read_photo_qr(img):
    detector = cv2.QRCodeDetector()

    # Scan the full image first.
    data, _, _ = detector.detectAndDecode(img)
    if data:
        return data.strip()

    # Generated test photos place the QR in the lower half.
    lower_half = img[img.shape[0] // 2:]
    gray = cv2.cvtColor(lower_half, cv2.COLOR_BGR2GRAY)
    enlarged = cv2.resize(
        gray,
        None,
        fx=2,
        fy=2,
        interpolation=cv2.INTER_CUBIC,
    )

    data, _, _ = detector.detectAndDecode(enlarged)
    return data.strip() if data else ""

def _process_single_photo(image_path, order_id, attempt):
    """
    Logic loop with fail_reason tracking:
    'no_qr', 'qr_not_found', 'no_face', 'no_layout', 'error'
    """
    from api.services.processing_service import broadcast_stage

    filename        = os.path.basename(image_path.split('?')[0])
    raw_id          = os.path.splitext(filename)[0].replace("cropped_", "")
    possible_sub_id = raw_id.split('_')[0] if '_' in raw_id else raw_id

    # Download and decode
    broadcast_stage(order_id, "read-qr")
    try:
        response  = requests.get(image_path, timeout=15)
        response.raise_for_status()
        img_array = np.frombuffer(response.content, np.uint8)
        img       = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
    except Exception as e:
        print(f"ERROR: Image download or decode crashed: {e}")
        attempt.fail_reason = 'error'
        subject = Subject.objects.filter(order_id=order_id, student_id=possible_sub_id).first()
        if subject:
            if not subject.original_photo_url:
                subject.original_photo_url = image_path
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason  = 'error'
            subject.save()
            return subject, 'manual_review'
        return None, 'manual_review'

    if img is None:
        attempt.fail_reason = 'error'
        attempt.source_photo_corrupt = True
        subject = Subject.objects.filter(order_id=order_id, student_id=possible_sub_id).first()
        if subject:
            if not subject.original_photo_url:
                subject.original_photo_url = image_path
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason  = 'error'
            subject.save()
            return subject, 'manual_review'
        return None, 'manual_review'

    # --- Step 1: QR Detection ---
    data = _read_photo_qr(img)
    attempt.qr_detected = bool(data)
    attempt.decoded_qr_data = data[:500]
    attempt.stage = 'reading_qr'
    print(f"DEBUG: QR data detected: '{data}'")

    if not data:
        print(f"DEBUG: No QR code found in photo {filename}.")
        attempt.fail_reason = 'no_qr'
        subject = Subject.objects.filter(order_id=order_id, student_id=possible_sub_id).first()
        if subject:
            if not subject.original_photo_url:
                subject.original_photo_url = image_path
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason  = 'no_qr'
            subject.save()
            return subject, 'manual_review'
        return None, 'manual_review'

    # --- Step 2: Match to DB ---
    attempt.stage = 'matching_subject'
    broadcast_stage(order_id, "match-subject")
    try:
        subject = Subject.objects.get(qr_code_data=data, order_id=order_id)
    except Subject.DoesNotExist:
        print(f"DEBUG: No subject found with qr_code_data='{data}' in order {order_id}")
        attempt.fail_reason = 'qr_not_found'
        subject = Subject.objects.filter(order_id=order_id, student_id=possible_sub_id).first()
        if subject:
            if not subject.original_photo_url:
                subject.original_photo_url = image_path

            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason  = 'qr_not_found'
            subject.save()
            return subject, 'manual_review'
        return None, 'manual_review'

    subject.original_photo_url = image_path
    subject.save(update_fields=["original_photo_url"])

    attempt.subject = subject
    attempt.record_matched = True

    # --- Step 3: Crop face ---
    attempt.stage = 'detecting_face'
    cropped_path, face_found, detector, confidence = _crop_face(order_id, img, image_path)
    attempt.detector = detector 
    attempt.face_confidence = confidence

    if not cropped_path or not face_found:
        subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
        subject.fail_reason  = 'no_face'
        subject.save()
        return subject, 'manual_review'

    # --- Step 4: Layout check ---
    attempt.stage = 'checking_layout'
    broadcast_stage(order_id, "confidence")
    try:
        layouts = subject.order.layouts.all()
        if not layouts.exists():
            subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
            subject.fail_reason  = 'no_layout'
            subject.save()
            return subject, 'manual_review'
    except Exception:
        subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
        subject.fail_reason  = 'no_layout'
        subject.save()
        return subject, 'manual_review'

    # --- Step 5: Render ID cards (front + back) ---
    attempt.stage = 'rendering_id'
    broadcast_stage(order_id, "generate-id")
    try:
        outputs = {}
        for layout in layouts:
            output = _render_id_card(cropped_path, subject, layout)
            outputs[layout.side] = output

        subject.processed_photo      = outputs.get('FRONT') or list(outputs.values())[0]
        subject.processed_photo_back = outputs.get('BACK')
        subject.photo_status = Subject.PhotoStatus.PROCESSED
        subject.fail_reason  = ''
        subject.save()
        return subject, 'processed'

    except Exception as e:
        print(f"ERROR: ID Card synthesis engine failed: {e}")
        subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
        subject.fail_reason  = 'error'
        subject.save()
        return subject, 'manual_review'


def _crop_face(order_id, img, image_path):
    """MediaPipe face detection with torso/QR skip guard."""
    from api.services.processing_service import broadcast_stage
    broadcast_stage(order_id, "extract-face")
    import urllib.request

    model_dir  = os.path.join(settings.MEDIA_ROOT, 'models')
    os.makedirs(model_dir, exist_ok=True)
    model_path = os.path.join(model_dir, 'blaze_face_short_range.tflite')

    if not os.path.exists(model_path):
        url = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
        try:
            urllib.request.urlretrieve(url, model_path)
        except Exception as e:
            print(f"ERROR: Failed downloading face detection model asset: {e}")
            return None, False, "", None

    h, w         = img.shape[:2]
    
    face_detected = False
    detector_name = "mediapipe"
    confidence = None

    try:
        import mediapipe as mp
        with mp.tasks.vision.FaceDetector.create_from_options(
            mp.tasks.vision.FaceDetectorOptions(
                base_options=mp.tasks.BaseOptions(model_asset_path=model_path),
                min_detection_confidence=0.5
            )
        ) as detector:
            mp_image = mp.Image(
                image_format=mp.ImageFormat.SRGB,
                data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            )
            results = detector.detect(mp_image)

            if results.detections:
                for detection in results.detections:
                    bbox = detection.bounding_box
                    if bbox.origin_y > (h * 0.55):
                        continue
                    x  = max(0, bbox.origin_x - int(0.05 * w))
                    y  = max(0, bbox.origin_y - int(0.18 * h))
                    x2 = min(w, bbox.origin_x + bbox.width  + int(0.05 * w))
                    y2 = min(h, bbox.origin_y + bbox.height + int(0.10 * h))
                    if detection.categories: 
                        confidence = float(detection.categories[0].score)
                    face_detected = True
                    break
    

    except Exception as e:
        detector_name = "haar"
        confidence = None
        
        print(f"DEBUG: MediaPipe Tasks init failed ({e}). Falling back to Haar Cascades...")
        try:
            cc_path      = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
            face_cascade = cv2.CascadeClassifier(cc_path)
            gray         = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            faces        = face_cascade.detectMultiScale(gray, 1.1, 4)

            for (fx, fy, fw, fh) in faces:
                if fy > (h * 0.55):
                    continue
                x  = max(0, fx - int(0.05 * w))
                y  = max(0, fy - int(0.18 * h))
                x2 = min(w, fx + fw + int(0.05 * w))
                y2 = min(h, fy + fh + int(0.10 * h))
                face_detected = True
                break
        except Exception as cascade_error:
            print(f"ERROR: Cascade fallback exception: {cascade_error}")

    if not face_detected:
        x, y, x2, y2 = int(w * 0.15), int(h * 0.05), int(w * 0.85), int(h * 0.55)

    cropped = img[y:y2, x:x2]

    if not settings.DEBUG:
        _, buf = cv2.imencode('.jpg', cropped)
        return buf.tobytes(), face_detected, detector_name, confidence
    else:
        out_dir  = os.path.join(settings.MEDIA_ROOT, 'cropped_faces')
        os.makedirs(out_dir, exist_ok=True)
        filename = f"cropped_{os.path.basename(image_path.split('/')[-1].split('?')[0])}"
        out      = os.path.join(out_dir, filename)
        cv2.imwrite(out, cropped)
        return out, face_detected, detector_name, confidence


def _render_id_card(cropped_path_or_bytes, subject, layout, *, background_bytes=None, preview=False):
    """
    Compose a single ID card face (front or back) using Pillow.

    Production  → uploads to Cloudinary, returns secure URL.
    Development → saves to media/final_ids/, returns relative path.
    """
    order = subject.order

    if background_bytes is None:
        response = requests.get(layout.background_image_url, timeout=15)
        response.raise_for_status()
        background_bytes = response.content
    
    with Image.open(BytesIO(background_bytes)) as background:
        card = background.convert('RGBA')

    card = card.resize((layout.card_width, layout.card_height))

    draw = ImageDraw.Draw(card)
    cfg  = layout.fields_config

    # Accept file path (dev) or raw bytes (prod)
    if getattr(layout, 'show_photo', True):
        if isinstance(cropped_path_or_bytes, (bytes, bytearray)):
            face_source = BytesIO(cropped_path_or_bytes)
        else:
            face_source = cropped_path_or_bytes
        
        with Image.open(face_source) as portrait:
            face = portrait.convert('RGBA')

        face = face.resize((layout.photo_width, layout.photo_height))
        card.paste(face, (layout.photo_x, layout.photo_y), face)

    def _get_font(size=24, family='Inter', bold=False, italic=False):
        family_key = ''.join(char for char in str(family).lower() if char.isalnum())
        style = 'bi' if bold and italic else 'b' if bold else 'i' if italic else ''
        font_candidates = {
            'inter': {
                '': ['Inter-Regular.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
                'b': ['Inter-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
                'i': ['Inter-Italic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf'],
                'bi': ['Inter-BoldItalic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'],
            },
            'arial': {
                '': ['Arial.ttf', '/usr/share/fonts/truetype/msttcorefonts/Arial.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf'],
                'b': ['Arial_Bold.ttf', '/usr/share/fonts/truetype/msttcorefonts/Arial_Bold.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf'],
                'i': ['Arial_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-Italic.ttf'],
                'bi': ['Arial_Bold_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-BoldItalic.ttf'],
            },
            'roboto': {
                '': ['Roboto-Regular.ttf', '/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Regular.ttf'],
                'b': ['Roboto-Bold.ttf', '/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Bold.ttf'],
                'i': ['Roboto-Italic.ttf', '/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Italic.ttf'],
                'bi': ['Roboto-BoldItalic.ttf', '/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-BoldItalic.ttf'],
            },
            'georgia': {
                '': ['Georgia.ttf', '/usr/share/fonts/truetype/msttcorefonts/Georgia.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'],
                'b': ['Georgia_Bold.ttf', '/usr/share/fonts/truetype/msttcorefonts/Georgia_Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'],
                'i': ['Georgia_Italic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf'],
                'bi': ['Georgia_Bold_Italic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf'],
            },
            'timesnewroman': {
                '': ['Times_New_Roman.ttf', '/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSerif-Regular.ttf'],
                'b': ['Times_New_Roman_Bold.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf'],
                'i': ['Times_New_Roman_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSerif-Italic.ttf'],
                'bi': ['Times_New_Roman_Bold_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSerif-BoldItalic.ttf'],
            },
            'couriernew': {
                '': ['Courier_New.ttf', '/usr/share/fonts/truetype/liberation2/LiberationMono-Regular.ttf'],
                'b': ['Courier_New_Bold.ttf', '/usr/share/fonts/truetype/liberation2/LiberationMono-Bold.ttf'],
                'i': ['Courier_New_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationMono-Italic.ttf'],
                'bi': ['Courier_New_Bold_Italic.ttf', '/usr/share/fonts/truetype/liberation2/LiberationMono-BoldItalic.ttf'],
            },
        }
        candidates = font_candidates.get(family_key, font_candidates['inter']).get(style, [])
        for path in candidates:
            try:
                return ImageFont.truetype(path, size)
            except (OSError, ValueError):
                continue
        return ImageFont.load_default()

    def place_text(field_key, text):
        if field_key not in cfg:
            return
        f = cfg[field_key]
        x, y = int(f.get('x', 0)), int(f.get('y', 0))
        box_width = max(1, int(f.get('width', card.width - x)))
        box_height = max(1, int(f.get('height', f.get('font_size', 24) * 2)))
        font_size = max(1, int(f.get('font_size', 24)))
        font = _get_font(
            font_size,
            f.get('font_family', 'Inter'),
            bool(f.get('bold', False)),
            bool(f.get('italic', False)),
        )
        color = f.get('color', '#000000')
        try:
            rgba = Image.new('RGBA', (1, 1), color).getpixel((0, 0))
        except (ValueError, TypeError):
            rgba = (0, 0, 0, 255)
        opacity = max(0.0, min(1.0, float(f.get('opacity', 1))))
        fill = (*rgba[:3], round(rgba[3] * opacity))
        align = f.get('text_align', f.get('align', 'left'))
        letter_spacing = float(f.get('letter_spacing', 0))
        line_height = max(0.5, min(3.0, float(f.get('line_height', 1.15))))

        def text_width(value):
            if not value:
                return 0
            if not letter_spacing:
                bounds = draw.textbbox((0, 0), value, font=font)
                return bounds[2] - bounds[0]
            return sum(draw.textlength(char, font=font) for char in value) + letter_spacing * max(0, len(value) - 1)

        # Wrap to the field's configured box so long names do not spill into
        # neighboring fields. Explicit newlines from imported values are kept.
        lines = []
        for paragraph in str(text).splitlines() or ['']:
            words = paragraph.split(' ')
            line = ''
            for word in words:
                candidate = word if not line else f'{line} {word}'
                if line and text_width(candidate) > box_width:
                    lines.append(line)
                    line = word
                else:
                    line = candidate
            lines.append(line)

        layer = Image.new('RGBA', (card.width, card.height), (0, 0, 0, 0))
        text_draw = ImageDraw.Draw(layer)
        y_cursor = y
        for line in lines:
            width = text_width(line)
            if align == 'center':
                line_x = x + (box_width - width) / 2
            elif align == 'right':
                line_x = x + box_width - width
            else:
                line_x = x

            if letter_spacing:
                char_x = line_x
                for char in line:
                    text_draw.text((round(char_x), y_cursor), char, fill=fill, font=font)
                    char_x += text_draw.textlength(char, font=font) + letter_spacing
            else:
                text_draw.text((round(line_x), y_cursor), line, fill=fill, font=font)

            if f.get('underline'):
                underline_y = y_cursor + font_size + 1
                text_draw.line((line_x, underline_y, line_x + width, underline_y), fill=fill, width=max(1, font_size // 16))
            y_cursor += round(font_size * line_height)
            if y_cursor >= y + box_height:
                break

        # Clip glyphs to the field box, then composite at the card position.
        mask = Image.new('L', card.size, 0)
        ImageDraw.Draw(mask).rectangle(
            (x, y, min(card.width - 1, x + box_width - 1), min(card.height - 1, y + box_height - 1)),
            fill=255,
        )
        layer.putalpha(Image.composite(layer.getchannel('A'), Image.new('L', card.size, 0), mask))
        card.alpha_composite(layer)

    if layout.show_full_name:
        place_text('full_name', subject.full_name)

    if layout.show_student_id:
        place_text('student_id', subject.student_id)

    if layout.show_grade_level:
        grade_and_section = ' / '.join(value for value in (subject.grade_level, subject.section) if value)
        place_text('grade_level', grade_and_section)

    if layout.show_school_name:
        place_text('school_name', order.school_name)

    if layout.show_school_year:
        place_text('batch_name', order.batch_name)

    if layout.show_signature_line and 'signature_line' in cfg:
        f = cfg['signature_line']
        sx, sy, sw = f['x'], f['y'], f.get('width', 200)
        draw.line([(sx, sy), (sx + sw, sy)], fill='#000000', width=2)

    if layout.show_qr_code and 'qr_code' in cfg:
        f  = cfg['qr_code']
        qr = qrcode.make(subject.student_id)
        qr = qr.resize((f.get('size', 100), f.get('size', 100)))
        card.paste(qr.convert('RGBA'), (f['x'], f['y']))

    if layout.show_barcode and 'barcode' in cfg:
        f       = cfg['barcode']
        CODE128 = barcode.get_barcode_class('code128')
        buf     = io.BytesIO()
        CODE128(subject.student_id, writer=ImageWriter()).write(buf)
        buf.seek(0)
        bc_img  = Image.open(buf).convert('RGBA')
        bc_img  = bc_img.resize((f.get('width', 200), f.get('height', 60)))
        card.paste(bc_img, (f['x'], f['y']))

    # Extra SIS fields
    CORE_FIELDS = {
        'full_name', 'student_id', 'grade_level', 'school_name',
        'batch_name', 'signature_line', 'qr_code', 'barcode',
    }
    
    extra_data = getattr(subject, 'extra_data', None) or {}
    for field_key, value in extra_data.items():
        if value is None or value == '':
            continue
        imported_key = f'extra:{field_key}'
        if imported_key in cfg:
            place_text(imported_key, str(value))
        # Keep rendering custom fields in layouts saved before the prefix was added.
        if field_key not in CORE_FIELDS and field_key in cfg:
            place_text(field_key, str(value))
    
    if preview: 
        buffer = BytesIO()
        card.convert('RGB').save(buffer, format='PNG')
        return buffer.getvalue()

    side_label = layout.side.lower()   # 'front' or 'back'

    if not settings.DEBUG:
        import cloudinary.uploader
        buf = io.BytesIO()
        card.convert('RGB').save(buf, format='PNG')
        buf.seek(0)
        result = cloudinary.uploader.upload(
            buf,
            folder=f'final_ids/order_{subject.order_id}',
            public_id=f"{subject.student_id}_id_{side_label}",
            resource_type='image',
            format='png',
            overwrite=True,
        )
        return result['secure_url']
    else:
        out_dir  = os.path.join(settings.MEDIA_ROOT, 'final_ids')
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, f"{subject.student_id}_id_{side_label}.png")
        card.save(out_path)
        return f"final_ids/{subject.student_id}_id_{side_label}.png"


def refresh_processed_layout_outputs(order_id, side, previous_layout):
    """Re-render processed cards after a layout edit, preserving their photo crop.

    The existing rendered card contains the exact portrait crop used previously.
    Extracting it from the old photo box avoids rerunning face detection or
    changing a manually adjusted crop just because text/layout styling changed.
    """
    import threading

    def refresh():
        try:
            from api.models.id_layout import IDLayout

            layout = IDLayout.objects.get(order_id=order_id, side=side)
            source_field = 'processed_photo' if side == 'FRONT' else 'processed_photo_back'
            target_field = source_field
            photo_geometry = (
                int(previous_layout.get('photo_x', 0)),
                int(previous_layout.get('photo_y', 0)),
                int(previous_layout.get('photo_width', 0)),
                int(previous_layout.get('photo_height', 0)),
            )
            old_card_size = (
                int(previous_layout.get('card_width', layout.card_width)),
                int(previous_layout.get('card_height', layout.card_height)),
            )
            subjects = Subject.objects.filter(
                order_id=order_id,
                photo_status=Subject.PhotoStatus.PROCESSED,
            ).select_related('order')
            for subject in subjects.iterator():
                old_output = getattr(subject, source_field)
                portrait_bytes = None
                try:
                    if old_output and previous_layout.get('show_photo', True) and min(photo_geometry[2:]) > 0:
                        if old_output.startswith(('http://', 'https://')):
                            response = requests.get(old_output, timeout=20)
                            response.raise_for_status()
                            old_image = Image.open(BytesIO(response.content)).convert('RGBA')
                        else:
                            old_path = os.path.join(settings.MEDIA_ROOT, old_output.lstrip('/'))
                            old_image = Image.open(old_path).convert('RGBA')

                        old_image = old_image.resize(old_card_size)
                        x, y, width, height = photo_geometry
                        portrait = old_image.crop((x, y, x + width, y + height))
                        portrait_buffer = BytesIO()
                        portrait.save(portrait_buffer, format='PNG')
                        portrait_bytes = portrait_buffer.getvalue()
                    elif layout.show_photo:
                        # Older layouts may have hidden the photo entirely. In
                        # that case, recover it from the original upload.
                        if not subject.original_photo_url:
                            continue
                        response = requests.get(subject.original_photo_url, timeout=20)
                        response.raise_for_status()
                        image_array = np.frombuffer(response.content, np.uint8)
                        source_image = cv2.imdecode(image_array, cv2.IMREAD_COLOR)
                        if source_image is None:
                            continue
                        cropped, face_found, _, _ = _crop_face(
                            order_id, source_image, subject.original_photo_url
                        )
                        if not cropped or not face_found:
                            continue
                        if isinstance(cropped, (bytes, bytearray)):
                            portrait_bytes = bytes(cropped)
                        else:
                            with open(cropped, 'rb') as portrait_file:
                                portrait_bytes = portrait_file.read()
                    elif not old_output:
                        continue

                    rendered = _render_id_card(portrait_bytes, subject, layout)
                    setattr(subject, target_field, rendered)
                    subject.is_approved = False
                    subject.operator_reviewed_at = None
                    subject.client_revision_resolved_at = None
                    subject.save(update_fields=[
                        target_field,
                        'is_approved',
                        'operator_reviewed_at',
                        'client_revision_resolved_at',
                        'updated_at',
                    ])
                except Exception:
                    logger.exception(
                        'Could not refresh processed card for subject %s, order %s side %s',
                        subject.id, order_id, side,
                    )
        except Exception:
            logger.exception('Could not refresh processed cards for order %s side %s', order_id, side)

    worker = threading.Thread(target=refresh, daemon=True)
    worker.start()


def _iter_print_sheet_images(order_id):
    """Yield one image at a time, with up to five front/back cards per sheet."""
    order    = Order.objects.get(id=order_id)
    subjects = list(order.subjects.filter(
        photo_status=Subject.PhotoStatus.PROCESSED
    ).order_by('student_id'))

    if not subjects:
        return []

    # Determine card dimensions from any layout on this order
    sample_layout = order.layouts.first()
    if not sample_layout:
        raise ValueError(f"Order {order_id} has no layouts configured.")

    card_w = sample_layout.card_width
    card_h = sample_layout.card_height

    # Process in chunks of CARDS_PER_ROW
    for chunk_start in range(0, len(subjects), CARDS_PER_ROW):
        chunk = subjects[chunk_start: chunk_start + CARDS_PER_ROW]

        # Sheet canvas dimensions
        n          = len(chunk)
        sheet_w    = PAGE_MARGIN_PX * 2 + n * card_w + (n - 1) * CARD_GAP_PX
        sheet_h    = PAGE_MARGIN_PX * 2 + 2 * card_h + ROW_GAP_PX   # front row + back row

        sheet = Image.new('RGB', (sheet_w, sheet_h), color='white')

        for col_idx, subject in enumerate(chunk):
            x_offset = PAGE_MARGIN_PX + col_idx * (card_w + CARD_GAP_PX)

            # ── Front card ──────────────────────────────────────────
            front_url = subject.processed_photo
            if front_url:
                if front_url.startswith('http'):
                    resp       = requests.get(front_url, timeout=15)
                    front_img  = Image.open(BytesIO(resp.content)).convert('RGB')
                else:
                    front_img  = Image.open(
                        os.path.join(settings.MEDIA_ROOT, front_url)
                    ).convert('RGB')
                front_img = front_img.resize((card_w, card_h))
                sheet.paste(front_img, (x_offset, PAGE_MARGIN_PX))

            # ── Back card (rotated 180° for flip-printing) ──────────
            back_url = subject.processed_photo_back
            if back_url:
                if back_url.startswith('http'):
                    resp      = requests.get(back_url, timeout=15)
                    back_img  = Image.open(BytesIO(resp.content)).convert('RGB')
                else:
                    back_img  = Image.open(
                        os.path.join(settings.MEDIA_ROOT, back_url)
                    ).convert('RGB')
                back_img  = back_img.resize((card_w, card_h))
                back_img  = back_img.rotate(180)             # flip for back-side alignment
                back_y    = PAGE_MARGIN_PX + card_h + ROW_GAP_PX
                sheet.paste(back_img, (x_offset, back_y))

        yield sheet


def compose_print_sheet(order_id):
    """Save generated print-sheet PNGs and return their paths or URLs."""
    sheet_results = []
    for page_num, sheet in enumerate(_iter_print_sheet_images(order_id), start=1):
        sheet_label = f"order_{order_id}_sheet_{page_num}"

        if not settings.DEBUG:
            import cloudinary.uploader
            buf = io.BytesIO()
            sheet.save(buf, format='PNG')
            buf.seek(0)
            result = cloudinary.uploader.upload(
                buf,
                folder=f'print_sheets/order_{order_id}',
                public_id=sheet_label,
                resource_type='image',
                format='png',
                overwrite=True,
            )
            sheet_results.append(result['secure_url'])
        else:
            out_dir  = os.path.join(settings.MEDIA_ROOT, 'print_sheets')
            os.makedirs(out_dir, exist_ok=True)
            out_path = os.path.join(out_dir, f"{sheet_label}.png")
            sheet.save(out_path)
            sheet_results.append(f"print_sheets/{sheet_label}.png")

    return sheet_results


def compose_print_sheet_pdf(order_id):
    """Create a direct, multi-page PDF with five subjects per page."""
    import tempfile

    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen import canvas

    sheet_iterator = iter(_iter_print_sheet_images(order_id))
    first_sheet = next(sheet_iterator, None)
    if first_sheet is None:
        return None

    pdf_file = tempfile.TemporaryFile()
    page_compression = canvas.Canvas(pdf_file, pageCompression=1)

    def add_sheet(sheet):
        jpeg_buffer = BytesIO()
        sheet.convert("RGB").save(jpeg_buffer, format="JPEG", quality=95, optimize=True)
        jpeg_buffer.seek(0)
        width = sheet.width * 72 / 300
        height = sheet.height * 72 / 300
        page_compression.setPageSize((width, height))
        page_compression.drawImage(ImageReader(jpeg_buffer), 0, 0, width=width, height=height)
        page_compression.showPage()

    try:
        add_sheet(first_sheet)
        for sheet in sheet_iterator:
            add_sheet(sheet)
        page_compression.save()
        pdf_file.seek(0)
        return pdf_file
    except Exception:
        pdf_file.close()
        raise


def finalize_order_production(order_id, expected_status=None, print_sheets_prepared=False):
    from django.db import transaction
    from django.db.models import Q
    from api.services.processing_service import broadcast_status

    with transaction.atomic():
        order = Order.objects.select_for_update().get(id=order_id)
        if expected_status is not None and order.status != expected_status:
            raise ValueError('The order status has changed. Refresh the order and try again.')

        if order.status == Order.Status.APPROVED:
            if not order.layouts.filter(side='FRONT', background_image_url__isnull=False).exclude(background_image_url='').exists():
                raise ValueError('Save a front layout before sending this order to print.')
            subjects = order.subjects.all()
            missing_output = Q(processed_photo='') | Q(processed_photo__isnull=True)
            if order.layouts.filter(side='BACK').exists():
                missing_output |= Q(processed_photo_back='') | Q(processed_photo_back__isnull=True)
            if (not subjects.exists() or
                    subjects.exclude(photo_status=Subject.PhotoStatus.PROCESSED, is_approved=True).exists() or
                    subjects.filter(missing_output).exists()):
                raise ValueError('Every subject must be processed, approved and have the required ID outputs before printing.')
            if not print_sheets_prepared and not compose_print_sheet(order_id):
                raise ValueError('No print sheets were generated. The order is still approved.')
            order.status = Order.Status.PRINTING
        elif order.status == Order.Status.PRINTING:
            order.status = Order.Status.COMPLETED
            order.completed_at = timezone.now()
        else:
            return False, None

        order.save(update_fields=['status', 'completed_at', 'updated_at'])
        new_status = order.status

        def notify():
            try:
                broadcast_status(order_id, new_status)
            except Exception:
                logger.exception('Could not broadcast the production status for order %s', order_id)

        transaction.on_commit(notify)
    return True, new_status
