import qrcode
import uuid
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
import cloudinary.uploader
from concurrent.futures import ThreadPoolExecutor, as_completed
from django.core.files.base import ContentFile
from django.conf import settings
from django.core.files.uploadedfile import InMemoryUploadedFile
import os


def create_named_qr_image(qr_value, subject_name):
    """Return a PNG containing the QR code with the subject name underneath."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=4
    )
    qr.add_data(qr_value)
    qr.make(fit=True)

    qr_image = qr.make_image(fill_color="black", back_color="white").convert("RGB")

    try:
        font = ImageFont.truetype(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            20
        )
    except OSError:
        font = ImageFont.load_default()

    name = (subject_name or "").strip()
    draw = ImageDraw.Draw(qr_image)
    left, top, right, bottom = draw.textbbox((0, 0), name, font=font)
    text_width = right - left
    text_height = bottom - top

    padding = 10
    canvas = Image.new(
        "RGB",
        (max(qr_image.width, text_width + padding * 2),
        qr_image.height + text_height + padding * 3),
        "white",
    )

    qr_x = (canvas.width - qr_image.width) // 2
    canvas.paste(qr_image, (qr_x, padding))

    text_x = (canvas.width - text_width) // 2
    text_y = qr_image.height + padding * 2
    ImageDraw.Draw(canvas).text(
        (text_x, text_y),
        name,
        fill="blace",
        font=font,
    )

    output = BytesIO()
    canvas.save(output, format="PNG")
    output.seek(0)

    return output

#generate unique QR code payload
def generate_qr_code_data(order_id, student_id):
    return str(uuid.uuid4())

def upload_qr_to_cloudinary(qr_data, student_id, order_id):
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_L,
        box_size=10,
        border=4,
    )
    qr.add_data(qr_data)
    qr.make(fit=True)
    img = qr.make_image(fill_color='black', back_color='white')

    buffer = BytesIO()
    img.save(buffer, format='PNG')
    buffer.seek(0)

    upload_result = cloudinary.uploader.upload(
        buffer,
        folder=f"qr_codes/order_{order_id}",
        public_id=f"student_{student_id}_{qr_data}",
        resource_type="image",
        format="png"
    )

    return upload_result['secure_url']
    

#Generate and save QR code for a student
def generate_student_qr(student, order_id):
    qr_data = generate_qr_code_data(order_id, student.student_id)
    qr_url = upload_qr_to_cloudinary(qr_data, student.id, order_id)

    student.qr_code_data = qr_data
    student.qr_code_url = qr_url
    student.save()

    return qr_data

def _process_single_student(student, order_id):
    """Generate QR data, upload to Cloudinary, return update tuple."""
    qr_data = generate_qr_code_data(order_id, student.student_id)
    qr_url = upload_qr_to_cloudinary(qr_data, student.id, order_id)
    return student.id, qr_data, qr_url


# Generate QR codes for multiple subjects in parallel
def bulk_generate_qr_codes(students, order_id):
    from api.models.subjects import Subject

    student_list = list(students)  # evaluate queryset once
    generated_count = 0
    failed_students = []
    updates = []

    with ThreadPoolExecutor(max_workers=20) as executor:
        futures = {
            executor.submit(_process_single_student, student, order_id): student
            for student in student_list
        }

        for future in as_completed(futures):
            student = futures[future]
            try:
                student_id, qr_data, qr_url = future.result()
                updates.append((student_id, qr_data, qr_url))
                generated_count += 1
            except Exception as e:
                print(f"❌ QR FAILED for {student.student_id}: {e}")
                failed_students.append({'student_id': student.student_id, 'error': str(e)})

    # Single bulk DB update instead of 400+ individual saves
    student_map = {s.id: s for s in student_list}
    students_to_update = []
    for student_id, qr_data, qr_url in updates:
        s = student_map[student_id]
        s.qr_code_data = qr_data
        s.qr_code_url = qr_url
        students_to_update.append(s)

    if students_to_update:
        Subject.objects.bulk_update(students_to_update, ['qr_code_data', 'qr_code_url'])

    return {
        'generated': generated_count,
        'failed': len(failed_students),
        'errors': failed_students
    }
