import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional, Tuple

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import CAPTCHA_SECRET, JWT_SECRET
from .database import get_db
from .models import User

TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days
CAPTCHA_TTL_SECONDS = 60 * 5  # 5 minutes

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        310000,
        dklen=64,
    ).hex()
    return f"{salt}:{derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, original_hex = stored_hash.split(":", 1)
    except ValueError:
        return False
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        310000,
        dklen=64,
    )
    original = bytes.fromhex(original_hex)
    return hmac.compare_digest(derived, original)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(payload: Dict[str, Any]) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    exp = int(time.time()) + TOKEN_TTL_SECONDS
    body_dict = {**payload, "exp": exp}
    body = _b64url_encode(json.dumps(body_dict).encode("utf-8"))
    sig = hmac.new(
        JWT_SECRET.encode("utf-8"),
        f"{header}.{body}".encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{header}.{body}.{_b64url_encode(sig)}"


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    header, body, sig = parts
    expected = hmac.new(
        JWT_SECRET.encode("utf-8"),
        f"{header}.{body}".encode("ascii"),
        hashlib.sha256,
    ).digest()
    if not hmac.compare_digest(sig, _b64url_encode(expected)):
        return None
    try:
        parsed = json.loads(_b64url_decode(body).decode("utf-8"))
    except Exception:
        return None
    if parsed.get("exp", 0) < int(time.time()):
        return None
    return parsed


def generate_math_captcha() -> Tuple[str, str, str]:
    """Generates a visual SVG arithmetic CAPTCHA + signed stateless token."""
    op = secrets.choice(["+", "-"])
    if op == "+":
        a = secrets.randbelow(18) + 4
        b = secrets.randbelow(15) + 2
        answer = a + b
    else:
        a = secrets.randbelow(15) + 12
        b = secrets.randbelow(9) + 2
        answer = a - b

    question_text = f"{a} {op} {b} = ?"
    nonce = secrets.token_hex(8)
    exp = int(time.time()) + CAPTCHA_TTL_SECONDS
    payload = _b64url_encode(
        json.dumps({"ans": str(answer), "nonce": nonce, "exp": exp}).encode("utf-8")
    )
    sig = hmac.new(
        CAPTCHA_SECRET.encode("utf-8"),
        payload.encode("ascii"),
        hashlib.sha256,
    ).digest()
    captcha_token = f"{payload}.{_b64url_encode(sig)}"

    # Render an SVG challenge image with noise lines so bots cannot read plain DOM text
    line1_y = secrets.randbelow(16) + 10
    line2_y = secrets.randbelow(16) + 26
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="48" viewBox="0 0 180 48">'
        '<rect width="180" height="48" rx="10" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="1.5"/>'
        f'<line x1="8" y1="{line1_y}" x2="172" y2="{line2_y}" stroke="#6ee7b7" stroke-width="1.5" stroke-dasharray="4 3"/>'
        f'<line x1="12" y1="{48 - line1_y}" x2="168" y2="{48 - line2_y}" stroke="#34d399" stroke-width="1" opacity="0.5"/>'
        f'<text x="90" y="31" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" '
        f'font-size="21" font-weight="700" letter-spacing="2" fill="#065f46">{question_text}</text>'
        "</svg>"
    )
    svg_data_uri = "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return captcha_token, svg_data_uri, question_text


def verify_math_captcha(captcha_token: str, user_answer: str) -> bool:
    if not captcha_token or "." not in captcha_token:
        return False
    payload, sig = captcha_token.split(".", 1)
    expected = hmac.new(
        CAPTCHA_SECRET.encode("utf-8"),
        payload.encode("ascii"),
        hashlib.sha256,
    ).digest()
    if not hmac.compare_digest(sig, _b64url_encode(expected)):
        return False
    try:
        data = json.loads(_b64url_decode(payload).decode("utf-8"))
    except Exception:
        return False
    if data.get("exp", 0) < int(time.time()):
        return False
    return hmac.compare_digest(str(user_answer).strip(), str(data.get("ans", "")).strip())


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    decoded = verify_access_token(credentials.credentials)
    if not decoded or "user_id" not in decoded:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    user = db.query(User).filter(User.id == int(decoded["user_id"])).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user
