from datetime import date, timedelta
from sqlalchemy.orm import Session

from .models import Budget, Expense, Group, GroupMember, RecurringExpense, User
from .services.finance import CATEGORIES, compute_split_shares

DEFAULT_BUDGETS = {
    "Food": 5000.0,
    "Groceries": 4500.0,
    "Travel": 2500.0,
    "Rent": 12000.0,
    "Utilities": 2500.0,
    "Entertainment": 2000.0,
    "Shopping": 3000.0,
    "Health": 1500.0,
    "Other": 1500.0,
}


def seed_new_user_workspace(db: Session, user: User) -> None:
    """Seeds default budgets, sample personal expenses, and a 'Flat 302' flatmate group."""
    for cat in CATEGORIES:
        db.add(
            Budget(
                user_id=user.id,
                category=cat,
                monthly_limit=DEFAULT_BUDGETS.get(cat, 2000.0),
            )
        )

    today = date.today()
    this_ym = today.strftime("%Y-%m")
    prev_month_last = today.replace(day=1) - timedelta(days=1)
    prev_ym = prev_month_last.strftime("%Y-%m")

    personal_samples = [
        (420.0, "Food", f"{this_ym}-02", "UPI", "Swiggy lunch bowl", "manual"),
        (185.0, "Travel", f"{this_ym}-04", "UPI", "Metro & auto commute", "manual"),
        (650.0, "Groceries", f"{this_ym}-06", "UPI", "Blinkit fresh veggies & milk", "UPI-auto"),
        (890.0, "Food", f"{this_ym}-07", "Card", "Weekend cafe & dinner", "manual"),
        (540.0, "Health", f"{this_ym}-09", "Cash", "Pharmacy vitamins & meds", "manual"),
        (1250.0, "Shopping", f"{this_ym}-11", "Card", "Desk lamp & home essentials", "manual"),
        (310.0, "Food", f"{prev_ym}-10", "UPI", "Zomato dinner order", "manual"),
        (520.0, "Groceries", f"{prev_ym}-14", "UPI", "Local kirana groceries", "manual"),
        (240.0, "Travel", f"{prev_ym}-18", "Cash", "Auto & cab rides", "manual"),
    ]
    for amt, cat, dt, mode, note, src in personal_samples:
        # Clamp day to valid calendar day in case today is day 1..10
        day_num = min(int(dt.split("-")[2]), 28)
        safe_date = f"{dt[:7]}-{day_num:02d}"
        if safe_date > today.isoformat() and dt[:7] == this_ym:
            safe_date = today.isoformat()
        db.add(
            Expense(
                user_id=user.id,
                group_id=None,
                amount=amt,
                category=cat,
                date=safe_date,
                split_type="personal",
                split_details={},
                payment_mode=mode,
                note=note,
                source=src,
            )
        )

    # Create sample "Flat 302" 5-roommate group from the PRD
    group = Group(
        name="Flat 302",
        description="5-flatmate shared household expenses",
        created_by=user.id,
    )
    db.add(group)
    db.flush()

    owner_member = GroupMember(
        group_id=group.id,
        user_id=user.id,
        name=user.name.split()[0],
        upi_id=user.upi_id or "me@okaxis",
        is_owner=True,
    )
    flatmates = [
        owner_member,
        GroupMember(group_id=group.id, name="Aman", upi_id="aman@okicici", is_owner=False),
        GroupMember(group_id=group.id, name="Priya", upi_id="priya@ybl", is_owner=False),
        GroupMember(group_id=group.id, name="Sahil", upi_id="sahil@paytm", is_owner=False),
        GroupMember(group_id=group.id, name="Neha", upi_id="neha@okhdfcbank", is_owner=False),
    ]
    for fm in flatmates:
        db.add(fm)
    db.flush()

    member_ids = [m.id for m in flatmates]
    _, eq_split = compute_split_shares("equal", 1500.0, member_ids, {"participant_ids": member_ids})
    _, wifi_split = compute_split_shares("equal", 1000.0, member_ids, {"participant_ids": member_ids})
    _, maid_split = compute_split_shares("equal", 2500.0, member_ids, {"participant_ids": member_ids})

    safe_d1 = f"{this_ym}-01"
    safe_d2 = today.isoformat()
    db.add(
        Expense(
            user_id=user.id,
            group_id=group.id,
            paid_by_member_id=owner_member.id,
            paid_by_name=owner_member.name,
            amount=1500.0,
            category="Groceries",
            date=safe_d2,
            split_type="equal",
            split_details=eq_split,
            payment_mode="UPI",
            note="Monthly veggies, milk & groceries",
            source="manual",
        )
    )
    db.add(
        Expense(
            user_id=user.id,
            group_id=group.id,
            paid_by_member_id=flatmates[1].id,
            paid_by_name=flatmates[1].name,
            amount=1000.0,
            category="Utilities",
            date=safe_d1,
            split_type="equal",
            split_details=wifi_split,
            payment_mode="UPI",
            note="Airtel Fiber WiFi bill",
            source="manual",
        )
    )
    db.add(
        Expense(
            user_id=user.id,
            group_id=group.id,
            paid_by_member_id=flatmates[2].id,
            paid_by_name=flatmates[2].name,
            amount=2500.0,
            category="Utilities",
            date=safe_d1,
            split_type="equal",
            split_details=maid_split,
            payment_mode="Cash",
            note="Maid & cleaning monthly",
            source="manual",
        )
    )

    # Seed recurring bills (personal + Flat 302)
    next_month = (today.replace(day=1) + timedelta(days=32)).replace(day=1).isoformat()
    db.add(
        RecurringExpense(
            user_id=user.id,
            group_id=group.id,
            title="Flat 302 WiFi Bill",
            amount=1000.0,
            category="Utilities",
            payment_mode="UPI",
            frequency="monthly",
            next_due_date=today.isoformat(),
            active=True,
        )
    )
    db.add(
        RecurringExpense(
            user_id=user.id,
            group_id=None,
            title="Spotify & OTT Bundle",
            amount=299.0,
            category="Entertainment",
            payment_mode="UPI",
            frequency="monthly",
            next_due_date=next_month,
            active=True,
        )
    )
    db.commit()
