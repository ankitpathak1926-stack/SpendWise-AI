from datetime import date, datetime, timedelta, timezone
import re
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .config import ANTHROPIC_API_KEY, CORS_ORIGINS, GEMINI_API_KEY, LLM_PROVIDER, OPENAI_API_KEY
from .database import Base, engine, get_db
from .models import AIInsight, Budget, Expense, Group, GroupMember, ReceiptScan, RecurringExpense, Settlement, User
from .schemas import (
    AIChatRequest,
    AuthResponse,
    BudgetUpsertRequest,
    CaptchaResponse,
    ExpenseCreateRequest,
    ExpenseUpdateRequest,
    GroupCreateRequest,
    GroupMemberAddRequest,
    LoginRequest,
    ProfileUpdateRequest,
    ReceiptConfirmRequest,
    RecurringCreateRequest,
    RegisterRequest,
    UpiImportRequest,
    UserOut,
    VoiceParseRequest,
    WhatIfRequest,
)
from .security import (
    create_access_token,
    generate_math_captcha,
    get_current_user,
    hash_password,
    verify_math_captcha,
    verify_password,
)
from .seed import seed_new_user_workspace
from .services.ai_chatbot import generate_chatbot_response
from .services.ai_engine import (
    compute_spending_analytics,
    generate_ai_insights_payload,
    parse_voice_command,
    simulate_what_if_savings,
)
from .services.ai_predictor import build_expense_predictions
from .services.receipt_scanner import scan_receipt_bytes
from .services.finance import (
    CATEGORIES,
    PAYMENT_MODES,
    auto_categorize,
    compute_group_ledger,
    compute_split_shares,
    normalize_category,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="SpendWise API",
    description="Single backend hub for SpendWise personal finance, flatmate splits, UPI settlement, AI savings, and Hinglish voice assistant.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _normalize_phone(raw: Optional[str]) -> Optional[str]:
    if not raw or not raw.strip():
        return None
    compact = re.sub(r"[\s().-]", "", raw.strip())
    if re.match(r"^[6-9]\d{9}$", compact):
        return f"+91{compact}"
    if re.match(r"^\+[1-9]\d{7,14}$", compact):
        return compact
    raise HTTPException(status_code=400, detail="Invalid mobile number. Enter 10-digit Indian mobile or +countrycode.")


def _advance_due_date(date_str: str, frequency: str) -> str:
    d = datetime.strptime(date_str[:10], "%Y-%m-%d").date()
    if frequency == "weekly":
        return (d + timedelta(days=7)).isoformat()
    if frequency == "yearly":
        try:
            return d.replace(year=d.year + 1).isoformat()
        except ValueError:
            return d.replace(year=d.year + 1, day=28).isoformat()
    # monthly
    month = d.month + 1
    year = d.year + (1 if month > 12 else 0)
    month = 1 if month > 12 else month
    day = min(d.day, 28)
    return date(year, month, day).isoformat()


def _serialize_expense(exp: Expense) -> Dict[str, Any]:
    return {
        "id": exp.id,
        "user_id": exp.user_id,
        "group_id": exp.group_id,
        "paid_by_member_id": exp.paid_by_member_id,
        "paid_by_name": exp.paid_by_name,
        "settlement_id": exp.settlement_id,
        "amount": round(float(exp.amount), 2),
        "category": exp.category,
        "date": exp.date,
        "split_type": exp.split_type,
        "split_details": exp.split_details or {},
        "payment_mode": exp.payment_mode,
        "note": exp.note,
        "source": exp.source,
        "created_at": exp.created_at.isoformat() if exp.created_at else None,
    }


def _get_user_group_or_404(db: Session, group_id: int, user_id: int) -> Group:
    group = db.query(Group).filter(Group.id == group_id, Group.created_by == user_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    return group


@app.get("/api/health")
def health_check():
    llm_active = bool(GEMINI_API_KEY or ANTHROPIC_API_KEY or OPENAI_API_KEY)
    return {
        "status": "ok",
        "service": "spendwise-fastapi",
        "llm_configured": llm_active,
        "llm_provider": LLM_PROVIDER if llm_active else "local_fallback",
    }


@app.get("/api/meta")
def get_meta():
    return {
        "categories": CATEGORIES,
        "payment_modes": PAYMENT_MODES,
        "llm_configured": bool(GEMINI_API_KEY or ANTHROPIC_API_KEY or OPENAI_API_KEY),
    }


# ---------------------------------------------------------------------------
# Auth & CAPTCHA Gate (Section 11)
# ---------------------------------------------------------------------------

@app.get("/api/auth/captcha", response_model=CaptchaResponse)
def get_captcha():
    token, svg_data_uri, _ = generate_math_captcha()
    return CaptchaResponse(captcha_token=token, svg_data_uri=svg_data_uri)


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if not verify_math_captcha(payload.captcha_token, payload.captcha_answer):
        raise HTTPException(status_code=400, detail="CAPTCHA verification failed. Please refresh and try again.")

    email = payload.email.strip().lower()
    if not re.match(r"^\S+@\S+\.\S+$", email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    phone = _normalize_phone(payload.phone)
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    if phone and db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="An account with this mobile number already exists.")

    user = User(
        name=payload.name.strip(),
        email=email,
        phone=phone,
        upi_id=payload.upi_id.strip() if payload.upi_id and payload.upi_id.strip() else None,
        monthly_income=float(payload.monthly_income or 0.0),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    seed_new_user_workspace(db, user)

    token = create_access_token({"user_id": user.id, "email": user.email})
    return AuthResponse(token=token, user=UserOut.model_validate(user))


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    if not verify_math_captcha(payload.captcha_token, payload.captcha_answer):
        raise HTTPException(status_code=400, detail="CAPTCHA verification failed. Please refresh and try again.")

    ident = payload.identifier.strip()
    if "@" in ident:
        user = db.query(User).filter(User.email == ident.lower()).first()
    else:
        phone = _normalize_phone(ident)
        user = db.query(User).filter(or_(User.phone == phone, User.email == ident.lower())).first()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials.")

    token = create_access_token({"user_id": user.id, "email": user.email})
    return AuthResponse(token=token, user=UserOut.model_validate(user))


@app.get("/api/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@app.put("/api/auth/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.phone is not None:
        new_phone = _normalize_phone(payload.phone)
        if new_phone:
            clash = db.query(User).filter(User.phone == new_phone, User.id != current_user.id).first()
            if clash:
                raise HTTPException(status_code=409, detail="Mobile number already in use.")
        current_user.phone = new_phone
    if payload.upi_id is not None:
        clean_upi = payload.upi_id.strip() or None
        current_user.upi_id = clean_upi
        owner_members = (
            db.query(GroupMember)
            .filter(GroupMember.user_id == current_user.id, GroupMember.is_owner.is_(True))
            .all()
        )
        for om in owner_members:
            om.upi_id = clean_upi
    if payload.monthly_income is not None:
        current_user.monthly_income = float(payload.monthly_income)

    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)


# ---------------------------------------------------------------------------
# Personal & Shared Expenses (Section 4.1 & 4.2)
# ---------------------------------------------------------------------------

@app.get("/api/expenses/auto-categorize")
def suggest_category(note: str = Query(default="")):
    return {"category": auto_categorize(note)}


@app.get("/api/expenses")
def list_expenses(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    category: Optional[str] = None,
    payment_mode: Optional[str] = None,
    group_id: Optional[int] = None,
    scope: str = Query(default="all", pattern="^(all|personal|group)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Expense).filter(Expense.user_id == current_user.id)
    if scope == "personal":
        q = q.filter(Expense.group_id.is_(None))
    elif scope == "group":
        q = q.filter(Expense.group_id.isnot(None))
    if group_id is not None:
        q = q.filter(Expense.group_id == group_id)
    if start_date:
        q = q.filter(Expense.date >= start_date)
    if end_date:
        q = q.filter(Expense.date <= end_date)
    if category and category != "All":
        q = q.filter(Expense.category == category)
    if payment_mode and payment_mode != "All":
        q = q.filter(Expense.payment_mode == payment_mode)

    rows = q.order_by(Expense.date.desc(), Expense.id.desc()).all()
    return {"expenses": [_serialize_expense(r) for r in rows]}


@app.post("/api/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    category = normalize_category(payload.category, payload.note)
    payment_mode = payload.payment_mode if payload.payment_mode in PAYMENT_MODES else "UPI"

    paid_by_member_id = None
    paid_by_name = current_user.name.split()[0]
    split_type = "personal"
    split_details: Dict[str, Any] = {}

    if payload.group_id is not None:
        group = _get_user_group_or_404(db, payload.group_id, current_user.id)
        members = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
        valid_ids = [m.id for m in members]
        if not valid_ids:
            raise HTTPException(status_code=400, detail="Group has no members")

        if payload.paid_by_member_id and payload.paid_by_member_id in valid_ids:
            payer = next(m for m in members if m.id == payload.paid_by_member_id)
        else:
            payer = next((m for m in members if m.is_owner), members[0])

        paid_by_member_id = payer.id
        paid_by_name = payer.name
        try:
            split_type, split_details = compute_split_shares(
                payload.split_type if payload.split_type != "personal" else "equal",
                payload.amount,
                valid_ids,
                payload.split_details,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    exp = Expense(
        user_id=current_user.id,
        group_id=payload.group_id,
        paid_by_member_id=paid_by_member_id,
        paid_by_name=paid_by_name,
        amount=round(float(payload.amount), 2),
        category=category,
        date=payload.date[:10],
        split_type=split_type,
        split_details=split_details,
        payment_mode=payment_mode,
        note=payload.note.strip(),
        source=payload.source or "manual",
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return {"expense": _serialize_expense(exp)}


@app.put("/api/expenses/{expense_id}")
def update_expense(
    expense_id: int,
    payload: ExpenseUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.user_id == current_user.id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found")

    if payload.note is not None:
        exp.note = payload.note.strip()
    if payload.amount is not None:
        exp.amount = round(float(payload.amount), 2)
    if payload.category is not None:
        exp.category = normalize_category(payload.category, exp.note)
    if payload.date is not None:
        exp.date = payload.date[:10]
    if payload.payment_mode is not None and payload.payment_mode in PAYMENT_MODES:
        exp.payment_mode = payload.payment_mode

    if exp.group_id is not None and (
        payload.split_type is not None or payload.split_details is not None or payload.amount is not None or payload.paid_by_member_id is not None
    ):
        members = db.query(GroupMember).filter(GroupMember.group_id == exp.group_id).all()
        valid_ids = [m.id for m in members]
        if payload.paid_by_member_id and payload.paid_by_member_id in valid_ids:
            payer = next(m for m in members if m.id == payload.paid_by_member_id)
            exp.paid_by_member_id = payer.id
            exp.paid_by_name = payer.name
        try:
            stype = payload.split_type or exp.split_type
            sdet = payload.split_details if payload.split_details is not None else (exp.split_details or {})
            exp.split_type, exp.split_details = compute_split_shares(stype, exp.amount, valid_ids, sdet)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(exp)
    return {"expense": _serialize_expense(exp)}


@app.delete("/api/expenses/{expense_id}")
def delete_expense(
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.user_id == current_user.id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(exp)
    db.commit()
    return {"deleted": True, "id": expense_id}


# ---------------------------------------------------------------------------
# Flatmate Groups, Ledgers & Debt Simplification (Section 4.2 & 5)
# ---------------------------------------------------------------------------

def _serialize_group(db: Session, group: Group) -> Dict[str, Any]:
    members = db.query(GroupMember).filter(GroupMember.group_id == group.id).order_by(GroupMember.id.asc()).all()
    unsettled = (
        db.query(Expense)
        .filter(Expense.group_id == group.id, Expense.settlement_id.is_(None))
        .order_by(Expense.date.desc(), Expense.id.desc())
        .all()
    )
    all_expenses = (
        db.query(Expense)
        .filter(Expense.group_id == group.id)
        .order_by(Expense.date.desc(), Expense.id.desc())
        .limit(50)
        .all()
    )
    settlements = (
        db.query(Settlement)
        .filter(Settlement.group_id == group.id)
        .order_by(Settlement.settled_at.desc(), Settlement.id.desc())
        .all()
    )
    ledger = compute_group_ledger(members, unsettled)
    return {
        "id": group.id,
        "name": group.name,
        "description": group.description or "",
        "created_at": group.created_at.isoformat() if group.created_at else None,
        "members": [
            {
                "id": m.id,
                "name": m.name,
                "upi_id": m.upi_id,
                "is_owner": bool(m.is_owner),
            }
            for m in members
        ],
        "ledger": ledger,
        "recent_expenses": [_serialize_expense(e) for e in all_expenses],
        "settlement_history": [
            {
                "id": s.id,
                "month": s.month,
                "total_settled": round(float(s.total_settled), 2),
                "transfers": s.transfers or [],
                "status": s.status,
                "settled_at": s.settled_at.isoformat() if s.settled_at else None,
            }
            for s in settlements
        ],
    }


@app.get("/api/groups")
def list_groups(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    groups = db.query(Group).filter(Group.created_by == current_user.id).order_by(Group.id.asc()).all()
    return {"groups": [_serialize_group(db, g) for g in groups]}


@app.post("/api/groups", status_code=status.HTTP_201_CREATED)
def create_group(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    group = Group(
        name=payload.name.strip(),
        description=(payload.description or "").strip(),
        created_by=current_user.id,
    )
    db.add(group)
    db.flush()

    owner_name = current_user.name.split()[0]
    db.add(
        GroupMember(
            group_id=group.id,
            user_id=current_user.id,
            name=owner_name,
            upi_id=current_user.upi_id,
            is_owner=True,
        )
    )
    seen_names = {owner_name.lower()}
    for m in payload.members:
        clean_name = m.name.strip()
        if clean_name and clean_name.lower() not in seen_names:
            seen_names.add(clean_name.lower())
            db.add(
                GroupMember(
                    group_id=group.id,
                    name=clean_name,
                    upi_id=m.upi_id.strip() if m.upi_id and m.upi_id.strip() else None,
                    is_owner=False,
                )
            )
    db.commit()
    db.refresh(group)
    return {"group": _serialize_group(db, group)}


@app.post("/api/groups/{group_id}/members", status_code=status.HTTP_201_CREATED)
def add_group_member(
    group_id: int,
    payload: GroupMemberAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    group = _get_user_group_or_404(db, group_id, current_user.id)
    member = GroupMember(
        group_id=group.id,
        name=payload.name.strip(),
        upi_id=payload.upi_id.strip() if payload.upi_id and payload.upi_id.strip() else None,
        is_owner=False,
    )
    db.add(member)
    db.commit()
    return {"group": _serialize_group(db, group)}


@app.post("/api/groups/{group_id}/settle")
def settle_group(
    group_id: int,
    month: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    group = _get_user_group_or_404(db, group_id, current_user.id)
    members = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
    unsettled = (
        db.query(Expense)
        .filter(Expense.group_id == group.id, Expense.settlement_id.is_(None))
        .all()
    )
    if not unsettled:
        raise HTTPException(status_code=400, detail="No unsettled expenses in this group.")

    ledger = compute_group_ledger(members, unsettled)
    transfers = ledger["simplified_transfers"]
    total_settled = round(sum(t["amount"] for t in transfers), 2)

    settlement = Settlement(
        group_id=group.id,
        month=month or date.today().strftime("%Y-%m"),
        transfers=transfers,
        total_settled=total_settled,
        status="settled",
        settled_by_user_id=current_user.id,
        settled_at=datetime.now(timezone.utc),
    )
    db.add(settlement)
    db.flush()

    for exp in unsettled:
        exp.settlement_id = settlement.id

    db.commit()
    return {"settlement": {
        "id": settlement.id,
        "month": settlement.month,
        "total_settled": total_settled,
        "transfers": transfers,
        "status": settlement.status,
    }, "group": _serialize_group(db, group)}


# ---------------------------------------------------------------------------
# Budgets & Recurring Bills (Section 4.1 & 4.2)
# ---------------------------------------------------------------------------

@app.get("/api/budgets")
def get_budgets(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    return {"budgets": {r.category: round(float(r.monthly_limit), 2) for r in rows}}


@app.put("/api/budgets")
def upsert_budgets(
    payload: BudgetUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for cat, limit in payload.budgets.items():
        if cat not in CATEGORIES:
            continue
        existing = (
            db.query(Budget)
            .filter(Budget.user_id == current_user.id, Budget.category == cat)
            .first()
        )
        val = max(0.0, round(float(limit), 2))
        if existing:
            existing.monthly_limit = val
        else:
            db.add(Budget(user_id=current_user.id, category=cat, monthly_limit=val))
    db.commit()
    rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    return {"budgets": {r.category: round(float(r.monthly_limit), 2) for r in rows}}


@app.get("/api/recurring")
def list_recurring(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(RecurringExpense)
        .filter(RecurringExpense.user_id == current_user.id)
        .order_by(RecurringExpense.next_due_date.asc())
        .all()
    )
    today_str = date.today().isoformat()
    return {
        "recurring": [
            {
                "id": r.id,
                "title": r.title,
                "amount": round(float(r.amount), 2),
                "category": r.category,
                "payment_mode": r.payment_mode,
                "frequency": r.frequency,
                "next_due_date": r.next_due_date,
                "group_id": r.group_id,
                "active": bool(r.active),
                "is_due": bool(r.active) and r.next_due_date <= today_str,
            }
            for r in rows
        ]
    }


@app.post("/api/recurring", status_code=status.HTTP_201_CREATED)
def create_recurring(
    payload: RecurringCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.group_id is not None:
        _get_user_group_or_404(db, payload.group_id, current_user.id)
    rec = RecurringExpense(
        user_id=current_user.id,
        group_id=payload.group_id,
        title=payload.title.strip(),
        amount=round(float(payload.amount), 2),
        category=normalize_category(payload.category, payload.title),
        payment_mode=payload.payment_mode if payload.payment_mode in PAYMENT_MODES else "UPI",
        frequency=payload.frequency if payload.frequency in ("weekly", "monthly", "yearly") else "monthly",
        next_due_date=payload.next_due_date[:10],
        active=True,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "title": rec.title}


@app.post("/api/recurring/{rec_id}/post")
def post_recurring_now(
    rec_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(RecurringExpense)
        .filter(RecurringExpense.id == rec_id, RecurringExpense.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Recurring rule not found")

    paid_by_member_id = None
    paid_by_name = current_user.name.split()[0]
    split_type = "personal"
    split_details: Dict[str, Any] = {}

    if rec.group_id is not None:
        members = db.query(GroupMember).filter(GroupMember.group_id == rec.group_id).all()
        valid_ids = [m.id for m in members]
        if valid_ids:
            owner = next((m for m in members if m.is_owner), members[0])
            paid_by_member_id = owner.id
            paid_by_name = owner.name
            split_type, split_details = compute_split_shares("equal", rec.amount, valid_ids, {"participant_ids": valid_ids})

    exp = Expense(
        user_id=current_user.id,
        group_id=rec.group_id,
        paid_by_member_id=paid_by_member_id,
        paid_by_name=paid_by_name,
        amount=rec.amount,
        category=rec.category,
        date=date.today().isoformat(),
        split_type=split_type,
        split_details=split_details,
        payment_mode=rec.payment_mode,
        note=f"{rec.title} (Recurring)",
        source="manual",
    )
    db.add(exp)
    rec.next_due_date = _advance_due_date(rec.next_due_date, rec.frequency)
    db.commit()
    return {"expense": _serialize_expense(exp), "next_due_date": rec.next_due_date}


@app.delete("/api/recurring/{rec_id}")
def delete_recurring(
    rec_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(RecurringExpense)
        .filter(RecurringExpense.id == rec_id, RecurringExpense.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Recurring rule not found")
    db.delete(rec)
    db.commit()
    return {"deleted": True}


# ---------------------------------------------------------------------------
# Simulated UPI Auto-Detection Import (Section 4.4)
# ---------------------------------------------------------------------------

@app.post("/api/upi/simulate-detect")
def simulate_upi_detect(current_user: User = Depends(get_current_user)):
    today = date.today()
    candidates = [
        {
            "id": "upi-sim-1",
            "amount": 245.0,
            "date": today.isoformat(),
            "note": "Swiggy Instamart - Milk & Bread",
            "upi_ref": "UPI/4352891042/instamart@icici",
            "payment_mode": "UPI",
        },
        {
            "id": "upi-sim-2",
            "amount": 160.0,
            "date": today.isoformat(),
            "note": "Rapido Auto Ride to Metro",
            "upi_ref": "UPI/4352892211/rapido@ybl",
            "payment_mode": "UPI",
        },
        {
            "id": "upi-sim-3",
            "amount": 480.0,
            "date": (today - timedelta(days=1)).isoformat(),
            "note": "Zepto Fresh Vegetables & Paneer",
            "upi_ref": "UPI/4352870019/zepto@okaxis",
            "payment_mode": "UPI",
        },
        {
            "id": "upi-sim-4",
            "amount": 199.0,
            "date": (today - timedelta(days=2)).isoformat(),
            "note": "Apollo Pharmacy Medicine",
            "upi_ref": "UPI/4352811104/apollo@paytm",
            "payment_mode": "UPI",
        },
    ]
    for item in candidates:
        item["category"] = auto_categorize(item["note"])
    return {
        "detected": candidates,
        "notice": "Simulated UPI notification / Account Aggregator feed for demo review.",
    }


@app.post("/api/upi/import", status_code=status.HTTP_201_CREATED)
def import_upi_transactions(
    payload: UpiImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    created = []
    for item in payload.items:
        paid_by_member_id = None
        paid_by_name = current_user.name.split()[0]
        split_type = "personal"
        split_details: Dict[str, Any] = {}

        if item.group_id is not None:
            _get_user_group_or_404(db, item.group_id, current_user.id)
            members = db.query(GroupMember).filter(GroupMember.group_id == item.group_id).all()
            valid_ids = [m.id for m in members]
            if valid_ids:
                owner = next((m for m in members if m.is_owner), members[0])
                paid_by_member_id = owner.id
                paid_by_name = owner.name
                split_type, split_details = compute_split_shares(
                    "equal", item.amount, valid_ids, {"participant_ids": valid_ids}
                )

        exp = Expense(
            user_id=current_user.id,
            group_id=item.group_id,
            paid_by_member_id=paid_by_member_id,
            paid_by_name=paid_by_name,
            amount=round(float(item.amount), 2),
            category=normalize_category(item.category, item.note),
            date=item.date[:10],
            split_type=split_type,
            split_details=split_details,
            payment_mode="UPI",
            note=item.note.strip(),
            source="UPI-auto",
        )
        db.add(exp)
        created.append(exp)
    db.commit()
    for exp in created:
        db.refresh(exp)
    return {"imported_count": len(created), "expenses": [_serialize_expense(e) for e in created]}


# ---------------------------------------------------------------------------
# AI Savings Assistant & Voice Hub (Section 4.3, 4.5, 10)
# ---------------------------------------------------------------------------

@app.get("/api/ai/insights")
async def get_ai_insights(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()
    budget_rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    budgets = {b.category: float(b.monthly_limit) for b in budget_rows}

    payload = await generate_ai_insights_payload(expenses, current_user.monthly_income, budgets)

    # Persist latest summary insight record
    db.add(
        AIInsight(
            user_id=current_user.id,
            period=payload["period"],
            insight_text=payload["ai_summary"],
            type="summary",
            metadata_json={"health_score": payload["health_score"], "savings_rate": payload["savings_rate"]},
        )
    )
    db.commit()
    return payload


@app.post("/api/ai/simulate")
def run_what_if_simulation(
    payload: WhatIfRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()
    budget_rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    budgets = {b.category: float(b.monthly_limit) for b in budget_rows}
    analytics = compute_spending_analytics(expenses, current_user.monthly_income, budgets)
    return simulate_what_if_savings(analytics, payload.cuts)


@app.post("/api/voice/parse")
async def parse_voice(
    payload: VoiceParseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    groups = db.query(Group).filter(Group.created_by == current_user.id).all()
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()

    ledgers = []
    for g in groups:
        members = db.query(GroupMember).filter(GroupMember.group_id == g.id).all()
        unsettled = (
            db.query(Expense)
            .filter(Expense.group_id == g.id, Expense.settlement_id.is_(None))
            .all()
        )
        ledger = compute_group_ledger(members, unsettled)
        ledger["id"] = g.id
        ledger["name"] = g.name
        ledgers.append(ledger)

    parsed = await parse_voice_command(
        payload.transcript,
        [g.name for g in groups],
        expenses,
        ledgers,
    )
    if parsed.get("group_name"):
        matched = next((g for g in groups if g.name.lower() == parsed["group_name"].lower()), None)
        parsed["group_id"] = matched.id if matched else None
    else:
        parsed["group_id"] = None
    return parsed


# ---------------------------------------------------------------------------
# AI Tools: Financial Chatbot, ML Expense Prediction, Receipt Scanner
# ---------------------------------------------------------------------------

@app.post("/api/ai/chat")
async def ai_financial_chat(
    payload: AIChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()
    budget_rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    budgets = {b.category: float(b.monthly_limit) for b in budget_rows}
    history = [{"role": h.role, "content": h.content} for h in payload.history]
    return await generate_chatbot_response(
        user_name=current_user.name,
        monthly_income=float(current_user.monthly_income or 0.0),
        expenses=expenses,
        budgets=budgets,
        message=payload.message,
        history=history,
    )


@app.get("/api/ai/predictions")
def get_ml_predictions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()
    budget_rows = db.query(Budget).filter(Budget.user_id == current_user.id).all()
    budgets = {b.category: float(b.monthly_limit) for b in budget_rows}
    return build_expense_predictions(expenses=expenses, budgets=budgets)


@app.post("/api/ai/receipt/scan")
async def scan_receipt(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    file_bytes = await file.read()
    try:
        extracted = await scan_receipt_bytes(file_bytes, file.filename or "receipt.jpg")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    duplicate_confirmed = (
        db.query(ReceiptScan)
        .filter(
            ReceiptScan.user_id == current_user.id,
            ReceiptScan.image_hash == extracted["image_hash"],
            ReceiptScan.status == "confirmed",
        )
        .first()
    )

    scan_record = ReceiptScan(
        user_id=current_user.id,
        image_hash=extracted["image_hash"],
        filename=(file.filename or "receipt.jpg")[:255],
        merchant=extracted["merchant"][:120],
        date=extracted["date"][:10],
        total_amount=extracted["total_amount"],
        suggested_category=extracted["suggested_category"],
        items_json=extracted["items"],
        confidence=extracted["confidence"],
        extraction_mode=extracted["extraction_mode"],
        status="pending",
    )
    db.add(scan_record)
    db.commit()
    db.refresh(scan_record)

    return {
        "scan_id": scan_record.id,
        "merchant": scan_record.merchant,
        "date": scan_record.date,
        "total_amount": scan_record.total_amount,
        "items": scan_record.items_json,
        "suggested_category": scan_record.suggested_category,
        "confidence": scan_record.confidence,
        "extraction_mode": scan_record.extraction_mode,
        "warning": extracted["warning"],
        "is_duplicate": duplicate_confirmed is not None,
        "duplicate_expense_id": duplicate_confirmed.expense_id if duplicate_confirmed else None,
    }


@app.post("/api/ai/receipt/confirm", status_code=status.HTTP_201_CREATED)
def confirm_receipt_scan(
    payload: ReceiptConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scan = (
        db.query(ReceiptScan)
        .filter(ReceiptScan.id == payload.scan_id, ReceiptScan.user_id == current_user.id)
        .first()
    )
    if not scan:
        raise HTTPException(status_code=404, detail="Receipt scan not found.")
    if scan.status == "confirmed":
        raise HTTPException(status_code=409, detail="This receipt scan has already been saved.")

    if not payload.allow_duplicate:
        dup = (
            db.query(ReceiptScan)
            .filter(
                ReceiptScan.user_id == current_user.id,
                ReceiptScan.image_hash == scan.image_hash,
                ReceiptScan.status == "confirmed",
            )
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=409,
                detail="Duplicate receipt detected: this receipt image was already saved as an expense.",
            )

    category = normalize_category(payload.category, payload.merchant)
    payment_mode = payload.payment_mode if payload.payment_mode in PAYMENT_MODES else "UPI"
    note_text = payload.note.strip() or f"{payload.merchant.strip()} (Receipt)"

    paid_by_member_id = None
    paid_by_name = current_user.name.split()[0]
    split_type = "personal"
    split_details: Dict[str, Any] = {}

    if payload.group_id is not None:
        group = _get_user_group_or_404(db, payload.group_id, current_user.id)
        members = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
        valid_ids = [m.id for m in members]
        if valid_ids:
            owner = next((m for m in members if m.is_owner), members[0])
            paid_by_member_id = owner.id
            paid_by_name = owner.name
            split_type, split_details = compute_split_shares(
                "equal", payload.amount, valid_ids, {"participant_ids": valid_ids}
            )

    exp = Expense(
        user_id=current_user.id,
        group_id=payload.group_id,
        paid_by_member_id=paid_by_member_id,
        paid_by_name=paid_by_name,
        amount=round(float(payload.amount), 2),
        category=category,
        date=payload.date[:10],
        split_type=split_type,
        split_details=split_details,
        payment_mode=payment_mode,
        note=note_text[:255],
        source="receipt-ai",
    )
    db.add(exp)
    db.flush()

    scan.merchant = payload.merchant.strip()[:120]
    scan.total_amount = round(float(payload.amount), 2)
    scan.date = payload.date[:10]
    scan.suggested_category = category
    scan.status = "confirmed"
    scan.expense_id = exp.id

    db.commit()
    db.refresh(exp)
    return {"expense": _serialize_expense(exp), "scan_id": scan.id}
