import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Use an isolated test SQLite database before importing app
TEST_DB = Path(__file__).resolve().parent / "test_spendwise.db"
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app  # noqa: E402
from app.security import generate_math_captcha  # noqa: E402
from app.services.finance import simplify_debts  # noqa: E402


client = TestClient(app)


def _solve_fresh_captcha():
    token, _svg, qtext = generate_math_captcha()
    # qtext format: "14 + 7 = ?" or "18 - 5 = ?"
    expr = qtext.split("=")[0].strip()
    parts = expr.split()
    a, op, b = int(parts[0]), parts[1], int(parts[2])
    ans = str(a + b if op == "+" else a - b)
    return token, ans


def test_debt_simplification_minimum_transfers():
    balances = [
        {"member_id": 1, "name": "Ravi", "upi_id": "ravi@okaxis", "net_balance": 1200.0},
        {"member_id": 2, "name": "Aman", "upi_id": "aman@okicici", "net_balance": -450.0},
        {"member_id": 3, "name": "Priya", "upi_id": "priya@ybl", "net_balance": -300.0},
        {"member_id": 4, "name": "Sahil", "upi_id": "sahil@paytm", "net_balance": -250.0},
        {"member_id": 5, "name": "Neha", "upi_id": "neha@okhdfc", "net_balance": -200.0},
    ]
    transfers = simplify_debts(balances)
    assert len(transfers) == 4
    assert sum(t["amount"] for t in transfers) == pytest.approx(1200.0)
    assert all(t["to_name"] == "Ravi" for t in transfers)
    assert transfers[0]["upi_link"].startswith("upi://pay?pa=ravi@okaxis")


def test_full_user_flow_captcha_groups_itemized_settle_ai_voice():
    # 1. Wrong CAPTCHA blocked
    token, _ = _solve_fresh_captcha()
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Ravi Kumar",
            "email": "ravi@example.com",
            "phone": "9876543210",
            "upi_id": "ravi@okicici",
            "monthly_income": 50000,
            "password": "password123",
            "captcha_token": token,
            "captcha_answer": "99999",
        },
    )
    assert bad_reg.status_code == 400

    # 2. Valid registration with CAPTCHA
    token, ans = _solve_fresh_captcha()
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Ravi Kumar",
            "email": "ravi@example.com",
            "phone": "9876543210",
            "upi_id": "ravi@okicici",
            "monthly_income": 50000,
            "password": "password123",
            "captcha_token": token,
            "captcha_answer": ans,
        },
    )
    assert reg.status_code == 201
    jwt_token = reg.json()["token"]
    headers = {"Authorization": f"Bearer {jwt_token}"}

    # 3. Verify seeded Flat 302 group exists
    groups_resp = client.get("/api/groups", headers=headers)
    assert groups_resp.status_code == 200
    groups = groups_resp.json()["groups"]
    assert len(groups) == 1
    flat = groups[0]
    assert flat["name"] == "Flat 302"
    assert len(flat["members"]) == 5

    # 4. Log itemized shared expense
    m_ids = [m["id"] for m in flat["members"]]
    itemized_resp = client.post(
        "/api/expenses",
        headers=headers,
        json={
            "amount": 500,
            "category": "Groceries",
            "date": "2026-12-20",
            "payment_mode": "UPI",
            "note": "Blinkit snacks & milk",
            "group_id": flat["id"],
            "paid_by_member_id": m_ids[0],
            "split_type": "itemized",
            "split_details": {
                "items": [
                    {"name": "Milk", "amount": 200, "member_ids": [m_ids[0], m_ids[1]]},
                    {"name": "Snacks", "amount": 300, "member_ids": [m_ids[2], m_ids[3], m_ids[4]]},
                ]
            },
        },
    )
    assert itemized_resp.status_code == 201
    assert itemized_resp.json()["expense"]["split_type"] == "itemized"

    # 5. Settle up group & verify ledger resets + history recorded
    settle_resp = client.post(f"/api/groups/{flat['id']}/settle", headers=headers)
    assert settle_resp.status_code == 200
    settled_group = settle_resp.json()["group"]
    assert settled_group["ledger"]["total_unsettled_spend"] == 0.0
    assert len(settled_group["settlement_history"]) == 1

    # 6. AI insights & What-If simulator
    ai_resp = client.get("/api/ai/insights", headers=headers)
    assert ai_resp.status_code == 200
    assert "health_score" in ai_resp.json()

    sim_resp = client.post("/api/ai/simulate", headers=headers, json={"cuts": {"Food": 2000}})
    assert sim_resp.status_code == 200
    assert sim_resp.json()["yearly_savings"] == 24000.0

    # 7. Hinglish voice command parsing
    voice_resp = client.post(
        "/api/voice/parse",
        headers=headers,
        json={"transcript": "Aaj 200 rupaye sabzi ke liye UPI se diye"},
    )
    assert voice_resp.status_code == 200
    vp = voice_resp.json()
    assert vp["intent"] == "log_expense"
    assert vp["amount"] == 200.0
    assert vp["category"] == "Groceries"
    assert vp["payment_mode"] == "UPI"

    # 8. Simulated UPI auto-detect & import
    upi_sim = client.post("/api/upi/simulate-detect", headers=headers)
    assert upi_sim.status_code == 200
    detected = upi_sim.json()["detected"]
    assert len(detected) >= 3
    upi_imp = client.post(
        "/api/upi/import",
        headers=headers,
        json={"items": [detected[0]]},
    )
    assert upi_imp.status_code == 201
    assert upi_imp.json()["imported_count"] == 1


def _register_test_user(email: str, name: str = "AI Tester"):
    token, ans = _solve_fresh_captcha()
    resp = client.post(
        "/api/auth/register",
        json={
            "name": name,
            "email": email,
            "monthly_income": 60000,
            "password": "password123",
            "captcha_token": token,
            "captcha_answer": ans,
        },
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['token']}"}


def test_ai_chatbot_ml_predictions_and_user_isolation():
    # Unauthenticated requests must be blocked
    assert client.post("/api/ai/chat", json={"message": "hi"}).status_code == 401
    assert client.get("/api/ai/predictions").status_code == 401

    headers_a = _register_test_user("user_a_ai@example.com", "Amit Sharma")
    headers_b = _register_test_user("user_b_ai@example.com", "Neha Verma")

    # Add 3 months of expenses for User A so Scikit-learn Ridge regression runs
    for ym, amt in [("2026-09", 4000.0), ("2026-10", 5000.0), ("2026-11", 6000.0)]:
        r = client.post(
            "/api/expenses",
            headers=headers_a,
            json={
                "amount": amt,
                "category": "Food",
                "date": f"{ym}-10",
                "payment_mode": "UPI",
                "note": "Monthly dining",
            },
        )
        assert r.status_code == 201

    # Chat: English & Hinglish
    chat_en = client.post(
        "/api/ai/chat",
        headers=headers_a,
        json={"message": "How can I save ₹5,000 next month?"},
    )
    assert chat_en.status_code == 200
    assert "reply" in chat_en.json()

    chat_hi = client.post(
        "/api/ai/chat",
        headers=headers_a,
        json={"message": "Is mahine sabse zyada kharch kis category me hua?"},
    )
    assert chat_hi.status_code == 200
    assert len(chat_hi.json()["reply"]) > 10

    # ML Predictions for User A (multi-month) vs User B (single seeded month -> isolated)
    pred_a = client.get("/api/ai/predictions", headers=headers_a)
    assert pred_a.status_code == 200
    pa = pred_a.json()
    assert pa["has_sufficient_data"] is True
    assert pa["next_month"]["predicted_total"] > 0
    assert len(pa["historical_months"]) >= 3
    assert len(pa["explanations"]) >= 2

    pred_b = client.get("/api/ai/predictions", headers=headers_b)
    assert pred_b.status_code == 200
    pb = pred_b.json()
    # User B should not see User A's 2026-09/10/11 expenses
    assert all(m["month"] not in ("2026-09", "2026-10") for m in pb["historical_months"])


def test_receipt_scanner_validation_scan_duplicate_and_confirm():
    import io
    from PIL import Image

    headers = _register_test_user("receipt_user@example.com", "Rohan Das")

    # 1. Invalid extension blocked
    bad_ext = client.post(
        "/api/ai/receipt/scan",
        headers=headers,
        files={"file": ("receipt.txt", b"not an image", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # 2. Valid PNG receipt scan -> returns pending preview, does NOT auto-create expense
    buf = io.BytesIO()
    Image.new("RGB", (120, 120), color=(240, 240, 240)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    before_count = len(client.get("/api/expenses", headers=headers).json()["expenses"])
    scan_resp = client.post(
        "/api/ai/receipt/scan",
        headers=headers,
        files={"file": ("blinkit_groceries.png", png_bytes, "image/png")},
    )
    assert scan_resp.status_code == 200
    scan_data = scan_resp.json()
    assert scan_data["suggested_category"] == "Groceries"
    assert scan_data["is_duplicate"] is False

    after_scan_count = len(client.get("/api/expenses", headers=headers).json()["expenses"])
    assert after_scan_count == before_count  # Never auto-saved before confirmation

    # 3. Confirm receipt -> creates expense
    confirm_resp = client.post(
        "/api/ai/receipt/confirm",
        headers=headers,
        json={
            "scan_id": scan_data["scan_id"],
            "merchant": "Blinkit",
            "amount": 349.50,
            "category": "Groceries",
            "date": "2026-12-23",
            "payment_mode": "UPI",
            "note": "Blinkit groceries",
        },
    )
    assert confirm_resp.status_code == 201
    assert confirm_resp.json()["expense"]["source"] == "receipt-ai"

    # 4. Re-uploading same receipt flags duplicate & blocks confirmation unless overridden
    dup_scan = client.post(
        "/api/ai/receipt/scan",
        headers=headers,
        files={"file": ("blinkit_groceries.png", png_bytes, "image/png")},
    )
    assert dup_scan.status_code == 200
    assert dup_scan.json()["is_duplicate"] is True

    blocked_dup = client.post(
        "/api/ai/receipt/confirm",
        headers=headers,
        json={
            "scan_id": dup_scan.json()["scan_id"],
            "merchant": "Blinkit",
            "amount": 349.50,
            "category": "Groceries",
            "date": "2026-12-23",
            "payment_mode": "UPI",
            "note": "Blinkit groceries",
            "allow_duplicate": False,
        },
    )
    assert blocked_dup.status_code == 409
