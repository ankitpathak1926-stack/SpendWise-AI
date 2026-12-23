from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

CATEGORIES = [
    "Food",
    "Travel",
    "Groceries",
    "Rent",
    "Utilities",
    "Entertainment",
    "Shopping",
    "Health",
    "Other",
]

PAYMENT_MODES = ["UPI", "Cash", "Card"]

CATEGORY_KEYWORDS: Dict[str, List[str]] = {
    "Groceries": [
        "grocer", "sabzi", "vegetable", "veggies", "milk", "doodh", "fruit",
        "kirana", "blinkit", "zepto", "instamart", "bigbasket", "dmart", "bread",
        "egg", "eggs", "paneer", "atta", "rice", "dal", "ration", "curd",
    ],
    "Food": [
        "food", "swiggy", "zomato", "dinner", "lunch", "breakfast", "chai",
        "coffee", "cafe", "restaurant", "pizza", "burger", "biryani", "snack",
        "khana", "tiffin", "mess", "canteen", "dhaba", "tea",
    ],
    "Travel": [
        "travel", "uber", "ola", "rapido", "auto", "rickshaw", "metro", "bus",
        "train", "flight", "fuel", "petrol", "diesel", "cab", "taxi", "parking",
        "toll", "ticket", "commute",
    ],
    "Rent": [
        "rent", "kiraya", "flat", "pg", "hostel", "lease", "maintenance", "deposit",
    ],
    "Utilities": [
        "wifi", "internet", "broadband", "electricity", "bijli", "water", "paani",
        "gas", "cylinder", "maid", "kamwali", "cook", "recharge", "mobile bill",
        "jio", "airtel", "bill", "utility", "utilities",
    ],
    "Entertainment": [
        "movie", "cinema", "netflix", "spotify", "prime", "hotstar", "game",
        "concert", "party", "outing", "bowling", "club", "subscription",
    ],
    "Shopping": [
        "amazon", "flipkart", "myntra", "clothes", "shoes", "shopping", "mall",
        "electronics", "gift", "furniture", "ikea", "household",
    ],
    "Health": [
        "health", "medicine", "dawai", "pharmacy", "apollo", "doctor", "clinic",
        "hospital", "gym", "fitness", "protein", "lab", "test", "medical",
    ],
}


def auto_categorize(note: str, fallback: str = "Other") -> str:
    text = (note or "").lower().strip()
    if not text:
        return fallback if fallback in CATEGORIES else "Other"
    for category, keywords in CATEGORY_KEYWORDS.items():
        for kw in keywords:
            if kw in text:
                return category
    return fallback if fallback in CATEGORIES else "Other"


def normalize_category(category: Optional[str], note: str = "") -> str:
    if category and category in CATEGORIES:
        return category
    if category:
        lowered = category.strip().lower()
        for valid in CATEGORIES:
            if valid.lower() == lowered:
                return valid
    return auto_categorize(note)


def build_upi_deep_link(
    upi_id: Optional[str],
    payee_name: str,
    amount: float,
    note: str = "SpendWise Flatmate Settlement",
) -> Optional[str]:
    if not upi_id or not upi_id.strip():
        return None
    pa = quote(upi_id.strip(), safe="@._-")
    pn = quote(payee_name.strip() or "Flatmate", safe="")
    am = f"{round(float(amount), 2):.2f}"
    tn = quote(note[:60], safe="")
    return f"upi://pay?pa={pa}&pn={pn}&am={am}&cu=INR&tn={tn}"


def compute_split_shares(
    split_type: str,
    amount: float,
    valid_member_ids: List[int],
    split_details: Dict[str, Any],
) -> Tuple[str, Dict[str, Any]]:
    """
    Normalizes and validates group split details into:
    {
      "shares": [{"member_id": int, "amount": float}],
      "percentages": {...} (optional),
      "items": [...] (optional for itemized)
    }
    """
    total_cents = int(round(amount * 100))
    if not valid_member_ids:
        raise ValueError("Group must have at least one member")

    stype = (split_type or "equal").lower()
    if stype not in ("equal", "percentage", "custom", "itemized"):
        raise ValueError("Invalid split_type. Must be equal, percentage, custom, or itemized.")

    if stype == "equal":
        participant_ids = split_details.get("participant_ids") or valid_member_ids
        participant_ids = [int(mid) for mid in participant_ids if int(mid) in valid_member_ids]
        if not participant_ids:
            participant_ids = list(valid_member_ids)
        # Deduplicate preserving order
        seen = set()
        unique_ids = []
        for mid in participant_ids:
            if mid not in seen:
                seen.add(mid)
                unique_ids.append(mid)
        count = len(unique_ids)
        base_cents = total_cents // count
        remainder = total_cents % count
        shares = []
        for idx, mid in enumerate(unique_ids):
            cents = base_cents + (1 if idx < remainder else 0)
            shares.append({"member_id": mid, "amount": round(cents / 100.0, 2)})
        return "equal", {"participant_ids": unique_ids, "shares": shares}

    if stype == "percentage":
        raw_pcts = split_details.get("percentages") or {}
        if not isinstance(raw_pcts, dict) or not raw_pcts:
            raise ValueError("percentages map is required for percentage split")
        parsed: Dict[int, float] = {}
        for k, v in raw_pcts.items():
            mid = int(k)
            if mid not in valid_member_ids:
                raise ValueError(f"Unknown member id {mid} in percentages")
            pct = float(v)
            if pct < 0:
                raise ValueError("Percentages cannot be negative")
            if pct > 0:
                parsed[mid] = pct
        total_pct = sum(parsed.values())
        if abs(total_pct - 100.0) > 0.5:
            raise ValueError(f"Percentages must add up to 100% (got {total_pct:.2f}%)")
        shares = []
        running_cents = 0
        mids = list(parsed.keys())
        for idx, mid in enumerate(mids):
            if idx == len(mids) - 1:
                cents = total_cents - running_cents
            else:
                cents = int(round(total_cents * (parsed[mid] / total_pct)))
                running_cents += cents
            shares.append({"member_id": mid, "amount": round(cents / 100.0, 2)})
        return "percentage", {"percentages": {str(k): v for k, v in parsed.items()}, "shares": shares}

    if stype == "custom":
        raw_amounts = split_details.get("amounts") or {}
        if not isinstance(raw_amounts, dict) or not raw_amounts:
            raise ValueError("amounts map is required for custom split")
        shares = []
        sum_cents = 0
        for k, v in raw_amounts.items():
            mid = int(k)
            if mid not in valid_member_ids:
                raise ValueError(f"Unknown member id {mid} in custom amounts")
            val = round(float(v), 2)
            if val < 0:
                raise ValueError("Custom split amounts cannot be negative")
            if val > 0:
                sum_cents += int(round(val * 100))
                shares.append({"member_id": mid, "amount": val})
        if abs(sum_cents - total_cents) > 2:
            raise ValueError(
                f"Custom split amounts (₹{sum_cents/100:.2f}) must equal total expense (₹{amount:.2f})"
            )
        return "custom", {"amounts": raw_amounts, "shares": shares}

    # itemized
    items = split_details.get("items") or []
    if not isinstance(items, list) or not items:
        raise ValueError("items list is required for itemized bill splitting")
    member_cents: Dict[int, int] = {}
    items_total_cents = 0
    normalized_items = []
    for item in items:
        name = str(item.get("name", "Item")).strip() or "Item"
        item_amount = float(item.get("amount", 0))
        if item_amount <= 0:
            raise ValueError(f"Item '{name}' must have amount > 0")
        assigned = [int(mid) for mid in (item.get("member_ids") or []) if int(mid) in valid_member_ids]
        if not assigned:
            raise ValueError(f"Item '{name}' must be assigned to at least one member")
        item_cents = int(round(item_amount * 100))
        items_total_cents += item_cents
        base = item_cents // len(assigned)
        rem = item_cents % len(assigned)
        for idx, mid in enumerate(assigned):
            member_cents[mid] = member_cents.get(mid, 0) + base + (1 if idx < rem else 0)
        normalized_items.append({
            "name": name,
            "amount": round(item_amount, 2),
            "member_ids": assigned,
        })

    if abs(items_total_cents - total_cents) > 2:
        raise ValueError(
            f"Itemized items sum (₹{items_total_cents/100:.2f}) must match expense total (₹{amount:.2f})"
        )

    shares = [
        {"member_id": mid, "amount": round(cents / 100.0, 2)}
        for mid, cents in member_cents.items()
        if cents > 0
    ]
    return "itemized", {"items": normalized_items, "shares": shares}


def compute_group_ledger(members: List[Any], unsettled_expenses: List[Any]) -> Dict[str, Any]:
    """
    Computes per-member total paid, total owed share, net balance, and simplified transfers.
    Positive balance = member is owed money. Negative balance = member owes money.
    """
    member_map: Dict[int, Dict[str, Any]] = {}
    for m in members:
        member_map[m.id] = {
            "member_id": m.id,
            "name": m.name,
            "upi_id": m.upi_id,
            "is_owner": bool(m.is_owner),
            "total_paid": 0.0,
            "total_share": 0.0,
            "net_balance": 0.0,
        }

    total_group_spend = 0.0
    for exp in unsettled_expenses:
        total_group_spend += float(exp.amount)
        payer_id = exp.paid_by_member_id
        if payer_id and payer_id in member_map:
            member_map[payer_id]["total_paid"] += float(exp.amount)

        shares = (exp.split_details or {}).get("shares") or []
        for s in shares:
            mid = int(s["member_id"])
            if mid in member_map:
                member_map[mid]["total_share"] += float(s["amount"])

    for entry in member_map.values():
        entry["total_paid"] = round(entry["total_paid"], 2)
        entry["total_share"] = round(entry["total_share"], 2)
        entry["net_balance"] = round(entry["total_paid"] - entry["total_share"], 2)

    simplified_transfers = simplify_debts(list(member_map.values()))
    return {
        "total_unsettled_spend": round(total_group_spend, 2),
        "unsettled_expense_count": len(unsettled_expenses),
        "members": list(member_map.values()),
        "simplified_transfers": simplified_transfers,
    }


def simplify_debts(member_balances: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Classic minimum-transaction debt simplification using greedy matching
    between largest debtor and largest creditor (integer paisa precision).
    """
    debtors: List[List[Any]] = []
    creditors: List[List[Any]] = []

    for m in member_balances:
        cents = int(round(float(m["net_balance"]) * 100))
        if cents < -1:
            debtors.append([m["member_id"], m["name"], m.get("upi_id"), -cents])
        elif cents > 1:
            creditors.append([m["member_id"], m["name"], m.get("upi_id"), cents])

    debtors.sort(key=lambda x: x[3], reverse=True)
    creditors.sort(key=lambda x: x[3], reverse=True)

    transfers: List[Dict[str, Any]] = []
    i, j = 0, 0
    while i < len(debtors) and j < len(creditors):
        d_id, d_name, _d_upi, d_amt = debtors[i]
        c_id, c_name, c_upi, c_amt = creditors[j]
        settle_cents = min(d_amt, c_amt)
        if settle_cents > 0:
            amt = round(settle_cents / 100.0, 2)
            transfers.append({
                "from_member_id": d_id,
                "from_name": d_name,
                "to_member_id": c_id,
                "to_name": c_name,
                "to_upi_id": c_upi,
                "amount": amt,
                "upi_link": build_upi_deep_link(
                    c_upi,
                    c_name,
                    amt,
                    f"SpendWise settle {d_name} to {c_name}",
                ),
            })
        debtors[i][3] -= settle_cents
        creditors[j][3] -= settle_cents
        if debtors[i][3] <= 1:
            i += 1
        if creditors[j][3] <= 1:
            j += 1

    return transfers
