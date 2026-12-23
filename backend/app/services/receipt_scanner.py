import base64
import hashlib
import io
import json
import re
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

import httpx
from PIL import Image, UnidentifiedImageError

from ..config import ANTHROPIC_API_KEY, GEMINI_API_KEY, LLM_MODEL, LLM_PROVIDER, OPENAI_API_KEY
from .finance import CATEGORIES, auto_categorize, normalize_category

MAX_RECEIPT_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}

FORMAT_TO_MIME = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
}


def validate_receipt_image(
    file_bytes: bytes,
    filename: str,
) -> Tuple[str, str, str]:
    """
    Validates file size, extension, and image integrity via Pillow.
    Returns (image_hash, mime_type, pil_format).
    Raises ValueError on invalid input.
    """
    if not file_bytes:
        raise ValueError("Uploaded file is empty.")
    if len(file_bytes) > MAX_RECEIPT_BYTES:
        raise ValueError("Receipt image exceeds maximum size of 5 MB.")

    lower_name = (filename or "").lower()
    if lower_name and not any(lower_name.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        raise ValueError("Unsupported file format. Please upload JPG, JPEG, PNG, or WEBP.")

    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(file_bytes)) as img:
            fmt = (img.format or "").upper()
            width, height = img.size
    except (UnidentifiedImageError, Exception):
        raise ValueError("Invalid or corrupted image file. Please upload a clear JPG, PNG, or WEBP receipt.")

    if fmt not in ALLOWED_PIL_FORMATS:
        raise ValueError(f"Unsupported image format '{fmt}'. Allowed: JPG, JPEG, PNG, WEBP.")
    if width < 40 or height < 40:
        raise ValueError("Image resolution is too small to read a receipt.")

    image_hash = hashlib.sha256(file_bytes).hexdigest()
    return image_hash, FORMAT_TO_MIME[fmt], fmt


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    try:
        return json.loads(text)
    except Exception:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except Exception:
                return None
    return None


async def _vision_extract_receipt(
    file_bytes: bytes,
    mime_type: str,
) -> Optional[Dict[str, Any]]:
    b64 = base64.b64encode(file_bytes).decode("ascii")
    prompt = (
        "Analyze this receipt image and extract transaction details. "
        "Return strict JSON with keys:\n"
        "- merchant (string, empty if unreadable)\n"
        "- date (YYYY-MM-DD string, empty if unreadable)\n"
        "- total_amount (number or null if unreadable)\n"
        "- items (array of {name: string, amount: number})\n"
        f"- suggested_category (one of {CATEGORIES})\n"
        "- confidence ('high' | 'medium' | 'low')\n"
        "- warning (string, empty if receipt is clear, otherwise explain what is unclear or damaged)\n"
        "Never guess or invent an amount if it is unreadable."
    )

    try:
        async with httpx.AsyncClient(timeout=22.0) as client:
            if LLM_PROVIDER == "gemini" and GEMINI_API_KEY:
                model = LLM_MODEL or "gemini-2.0-flash"
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={GEMINI_API_KEY}",
                    json={
                        "contents": [
                            {
                                "parts": [
                                    {"text": prompt},
                                    {"inlineData": {"mimeType": mime_type, "data": b64}},
                                ]
                            }
                        ]
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                    text = "".join(p.get("text", "") for p in parts)
                    return _extract_json_block(text)

            if LLM_PROVIDER == "anthropic" and ANTHROPIC_API_KEY:
                model = LLM_MODEL or "claude-3-5-sonnet-latest"
                resp = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": ANTHROPIC_API_KEY,
                        "anthropic-version": "2023-06-01",
                        "content-type": "application/json",
                    },
                    json={
                        "model": model,
                        "max_tokens": 700,
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {
                                        "type": "image",
                                        "source": {
                                            "type": "base64",
                                            "media_type": mime_type,
                                            "data": b64,
                                        },
                                    },
                                    {"type": "text", "text": prompt},
                                ],
                            }
                        ],
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = "".join(
                        blk.get("text", "") for blk in data.get("content", []) if blk.get("type") == "text"
                    )
                    return _extract_json_block(text)

            if OPENAI_API_KEY:
                model = LLM_MODEL or "gpt-4o-mini"
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {OPENAI_API_KEY}",
                        "content-type": "application/json",
                    },
                    json={
                        "model": model,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {
                                        "type": "image_url",
                                        "image_url": {"url": f"data:{mime_type};base64,{b64}"},
                                    },
                                ],
                            }
                        ],
                        "max_tokens": 700,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return _extract_json_block(data["choices"][0]["message"]["content"])
    except Exception:
        return None
    return None


async def scan_receipt_bytes(
    file_bytes: bytes,
    filename: str,
) -> Dict[str, Any]:
    image_hash, mime_type, _fmt = validate_receipt_image(file_bytes, filename)
    today_str = date.today().isoformat()

    vision_data = await _vision_extract_receipt(file_bytes, mime_type)
    if vision_data:
        merchant = str(vision_data.get("merchant") or "").strip()
        raw_date = str(vision_data.get("date") or "").strip()
        parsed_date = raw_date if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_date) else today_str
        raw_amount = vision_data.get("total_amount")
        try:
            total_amount = round(float(raw_amount), 2) if raw_amount is not None and float(raw_amount) > 0 else None
        except (TypeError, ValueError):
            total_amount = None

        items: List[Dict[str, Any]] = []
        for it in (vision_data.get("items") or []):
            if isinstance(it, dict) and it.get("name"):
                try:
                    amt = round(float(it.get("amount", 0)), 2)
                except (TypeError, ValueError):
                    amt = 0.0
                items.append({"name": str(it["name"]).strip(), "amount": max(0.0, amt)})

        suggested_cat = normalize_category(vision_data.get("suggested_category"), merchant)
        confidence = str(vision_data.get("confidence") or "medium").lower()
        if confidence not in ("high", "medium", "low"):
            confidence = "medium"
        warning = str(vision_data.get("warning") or "").strip()

        return {
            "image_hash": image_hash,
            "merchant": merchant,
            "date": parsed_date,
            "total_amount": total_amount,
            "items": items,
            "suggested_category": suggested_cat,
            "confidence": confidence,
            "extraction_mode": "vision_ai",
            "warning": warning or (
                "Could not clearly read total amount. Please enter it before saving." if total_amount is None else ""
            ),
        }

    # Local fallback when no external Vision LLM key is configured
    clean_stem = re.sub(r"\.[a-zA-Z0-9]+$", "", filename or "")
    clean_stem = re.sub(r"[_-]+", " ", clean_stem).strip()
    suggested_cat = auto_categorize(clean_stem)
    return {
        "image_hash": image_hash,
        "merchant": clean_stem[:80] if clean_stem and not clean_stem.lower().startswith("img") else "",
        "date": today_str,
        "total_amount": None,
        "items": [],
        "suggested_category": suggested_cat,
        "confidence": "low",
        "extraction_mode": "manual_review_fallback",
        "warning": (
            "Vision OCR API key is not configured on the server. "
            "Your receipt image is validated and attached—please review and fill in the merchant and total amount before saving."
        ),
    }
