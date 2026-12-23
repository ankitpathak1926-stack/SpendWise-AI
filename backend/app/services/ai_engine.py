import json
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import httpx

from ..config import ANTHROPIC_API_KEY, LLM_MODEL, LLM_PROVIDER, OPENAI_API_KEY
from .finance import CATEGORIES, auto_categorize


def _parse_date(date_str: str) -> Optional[date]:
    try:
        return datetime.strptime(date_str[:10], "%Y-%m-%d").date()
    except Exception:
        return None


def compute_spending_analytics(
    expenses: List[Any],
    monthly_income: float,
    budgets: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    today = date.today()
    current_ym = today.strftime("%Y-%m")
    first_of_this_month = today.replace(day=1)
    last_month_end = first_of_this_month - timedelta(days=1)
    prev_ym = last_month_end.strftime("%Y-%m")

    this_month_by_cat: Dict[str, float] = {}
    prev_month_by_cat: Dict[str, float] = {}
    weekday_total = 0.0
    weekday_days = set()
    weekend_total = 0.0
    weekend_days = set()
    payment_modes: Dict[str, float] = {}

    for exp in expenses:
        amt = float(exp.amount)
        cat = exp.category
        ym = exp.date[:7]
        mode = exp.payment_mode or "UPI"
        if ym == current_ym:
            this_month_by_cat[cat] = this_month_by_cat.get(cat, 0.0) + amt
            payment_modes[mode] = payment_modes.get(mode, 0.0) + amt
            d = _parse_date(exp.date)
            if d:
                if d.weekday() >= 5:
                    weekend_total += amt
                    weekend_days.add(d)
                else:
                    weekday_total += amt
                    weekday_days.add(d)
        elif ym == prev_ym:
            prev_month_by_cat[cat] = prev_month_by_cat.get(cat, 0.0) + amt

    this_month_total = round(sum(this_month_by_cat.values()), 2)
    prev_month_total = round(sum(prev_month_by_cat.values()), 2)

    savings_rate = 0.0
    monthly_surplus = 0.0
    if monthly_income > 0:
        monthly_surplus = round(monthly_income - this_month_total, 2)
        savings_rate = round((monthly_surplus / monthly_income) * 100.0, 1)

    top_category = max(this_month_by_cat.items(), key=lambda x: x[1])[0] if this_month_by_cat else "Food"
    top_category_amount = round(this_month_by_cat.get(top_category, 0.0), 2)

    # Category month-over-month spikes
    patterns: List[str] = []
    suggestions: List[str] = []

    for cat, amt in sorted(this_month_by_cat.items(), key=lambda x: x[1], reverse=True):
        prev_amt = prev_month_by_cat.get(cat, 0.0)
        if prev_amt > 0:
            pct_diff = ((amt - prev_amt) / prev_amt) * 100.0
            if pct_diff >= 15:
                patterns.append(
                    f"You spent {pct_diff:.0f}% more on {cat} this month (₹{amt:,.0f} vs ₹{prev_amt:,.0f} last month)."
                )
            elif pct_diff <= -15:
                patterns.append(
                    f"Great discipline: your {cat} spend dropped by {abs(pct_diff):.0f}% compared to last month."
                )

    avg_weekend = (weekend_total / max(len(weekend_days), 1)) if weekend_days else 0.0
    avg_weekday = (weekday_total / max(len(weekday_days), 1)) if weekday_days else 0.0
    if avg_weekend > 0 and avg_weekday > 0 and avg_weekend > avg_weekday * 1.25:
        ratio = ((avg_weekend - avg_weekday) / avg_weekday) * 100.0
        patterns.append(
            f"Weekend spending spike detected: your average weekend spend is {ratio:.0f}% higher than weekdays (₹{avg_weekend:,.0f}/day vs ₹{avg_weekday:,.0f}/day)."
        )

    if not patterns:
        if this_month_total > 0:
            patterns.append(
                f"{top_category} is your largest expense bucket this month at ₹{top_category_amount:,.0f} ({(top_category_amount / this_month_total * 100):.0f}% of total spend)."
            )
        else:
            patterns.append("Add expenses this month to unlock week-over-week and category spike detection.")

    # Actionable suggestions
    discretionary = [
        (cat, amt)
        for cat, amt in this_month_by_cat.items()
        if cat in ("Food", "Entertainment", "Shopping", "Travel")
    ]
    discretionary.sort(key=lambda x: x[1], reverse=True)
    if discretionary:
        leak_cat, leak_amt = discretionary[0]
        suggested_cut = max(500.0, round((leak_amt * 0.2) / 100.0) * 100.0)
        suggestions.append(
            f"Trimming {leak_cat} by ₹{suggested_cut:,.0f}/month saves ₹{suggested_cut * 12:,.0f} per year."
        )
    if budgets:
        for cat, limit in budgets.items():
            if limit > 0:
                spent = this_month_by_cat.get(cat, 0.0)
                if spent > limit:
                    suggestions.append(
                        f"Your {cat} budget (₹{limit:,.0f}) is exceeded by ₹{spent - limit:,.0f}. Shift remaining purchases to home-cooked or pooled flatmate buys."
                    )

    if monthly_income > 0 and savings_rate < 20:
        target_save = round(monthly_income * 0.2, 0)
        suggestions.append(
            f"Aim for at least a 20% savings rate (₹{target_save:,.0f}/month). Currently you are at {savings_rate:.1f}%."
        )
    elif monthly_income > 0 and monthly_surplus > 2000:
        suggestions.append(
            f"You have a healthy projected monthly surplus of ₹{monthly_surplus:,.0f}. Automate a monthly transfer on payday so surplus stays invested."
        )

    if not suggestions:
        suggestions.append("Tag all cash and UPI spends with Payment Mode to catch small recurring leaks like chai, snacks, and delivery fees.")

    # Financial Health Score (0-100)
    score = 65
    if monthly_income > 0:
        if savings_rate >= 30:
            score += 25
        elif savings_rate >= 20:
            score += 18
        elif savings_rate >= 10:
            score += 8
        elif savings_rate < 0:
            score -= 20
    if prev_month_total > 0 and this_month_total <= prev_month_total:
        score += 10
    if budgets:
        over_count = sum(1 for cat, lim in budgets.items() if lim > 0 and this_month_by_cat.get(cat, 0.0) > lim)
        score -= over_count * 5
    score = max(15, min(98, score))

    health_grade = "Excellent" if score >= 80 else ("Good" if score >= 60 else "Needs Attention")

    investment_ideas = [
        {
            "title": "Emergency Liquid Fund / Sweep-in FD",
            "why": "Keep 3–6 months of flat rent and essential expenses accessible within 24 hours.",
            "risk": "Low",
        },
        {
            "title": "Nifty 50 / Nifty Next 50 Index SIP",
            "why": "Long-term wealth compounding for goals 5+ years away using monthly surplus.",
            "risk": "Moderate-High",
        },
        {
            "title": "Short-Term Recurring Deposit (RD)",
            "why": "Ideal for saving ₹25,000–₹50,000 toward an annual travel or gadget goal.",
            "risk": "Low",
        },
    ]

    return {
        "period": current_ym,
        "this_month_total": this_month_total,
        "prev_month_total": prev_month_total,
        "monthly_income": round(monthly_income, 2),
        "monthly_surplus": monthly_surplus,
        "savings_rate": savings_rate,
        "top_category": top_category,
        "top_category_amount": top_category_amount,
        "category_totals": {k: round(v, 2) for k, v in this_month_by_cat.items()},
        "payment_mode_totals": {k: round(v, 2) for k, v in payment_modes.items()},
        "weekend_avg_daily": round(avg_weekend, 2),
        "weekday_avg_daily": round(avg_weekday, 2),
        "health_score": score,
        "health_grade": health_grade,
        "patterns": patterns,
        "suggestions": suggestions,
        "investment_ideas": investment_ideas,
        "disclaimer": "Educational insights only — not SEBI-registered investment or financial advice.",
    }


async def _call_llm_json(system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
    provider = LLM_PROVIDER
    try:
        async with httpx.AsyncClient(timeout=14.0) as client:
            if provider == "anthropic" and ANTHROPIC_API_KEY:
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
                        "max_tokens": 550,
                        "system": system_prompt,
                        "messages": [{"role": "user", "content": user_prompt}],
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
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = data["choices"][0]["message"]["content"]
                    return _extract_json_block(text)
    except Exception:
        return None
    return None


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


async def generate_ai_insights_payload(
    expenses: List[Any],
    monthly_income: float,
    budgets: Dict[str, float],
) -> Dict[str, Any]:
    analytics = compute_spending_analytics(expenses, monthly_income, budgets)
    llm_active = bool(ANTHROPIC_API_KEY or OPENAI_API_KEY)
    analytics["llm_mode"] = "external_llm" if llm_active else "local_statistical_engine"

    if llm_active and analytics["this_month_total"] > 0:
        sys_prompt = (
            "You are SpendWise AI Savings Assistant for an Indian young professional/flatmate. "
            "Given aggregate monthly spending totals (no PII), return strict JSON with keys: "
            "'summary' (1-2 crisp sentences), 'patterns' (list of 2 concise observations), "
            "and 'suggestions' (list of 3 actionable ₹ saving tips)."
        )
        user_prompt = json.dumps({
            "this_month_total": analytics["this_month_total"],
            "prev_month_total": analytics["prev_month_total"],
            "monthly_income": analytics["monthly_income"],
            "savings_rate_pct": analytics["savings_rate"],
            "category_totals_inr": analytics["category_totals"],
            "weekend_avg_daily": analytics["weekend_avg_daily"],
            "weekday_avg_daily": analytics["weekday_avg_daily"],
        })
        enriched = await _call_llm_json(sys_prompt, user_prompt)
        if enriched:
            if isinstance(enriched.get("patterns"), list) and enriched["patterns"]:
                analytics["patterns"] = [str(p) for p in enriched["patterns"][:4]]
            if isinstance(enriched.get("suggestions"), list) and enriched["suggestions"]:
                analytics["suggestions"] = [str(s) for s in enriched["suggestions"][:4]]
            if enriched.get("summary"):
                analytics["ai_summary"] = str(enriched["summary"])

    if "ai_summary" not in analytics:
        if analytics["monthly_income"] > 0:
            analytics["ai_summary"] = (
                f"This month you spent ₹{analytics['this_month_total']:,.0f} against ₹{analytics['monthly_income']:,.0f} income "
                f"({analytics['savings_rate']:.1f}% savings rate). Top category: {analytics['top_category']}."
            )
        else:
            analytics["ai_summary"] = (
                f"You spent ₹{analytics['this_month_total']:,.0f} this month, led by {analytics['top_category']} "
                f"(₹{analytics['top_category_amount']:,.0f}). Add your monthly income in Profile to track your savings rate."
            )
    return analytics


def simulate_what_if_savings(
    analytics: Dict[str, Any],
    cuts: Dict[str, float],
) -> Dict[str, Any]:
    monthly_savings = 0.0
    breakdown = []
    cat_totals = analytics.get("category_totals", {})
    for cat, cut_val in cuts.items():
        cut = max(0.0, float(cut_val))
        if cut > 0:
            current_cat = float(cat_totals.get(cat, 0.0))
            monthly_savings += cut
            breakdown.append({
                "category": cat,
                "current_monthly": round(current_cat, 2),
                "cut_monthly": round(cut, 2),
                "new_monthly": round(max(0.0, current_cat - cut), 2),
                "annual_saved": round(cut * 12, 2),
            })

    monthly_income = float(analytics.get("monthly_income", 0.0))
    current_spend = float(analytics.get("this_month_total", 0.0))
    projected_spend = max(0.0, current_spend - monthly_savings)
    new_savings_rate = (
        round(((monthly_income - projected_spend) / monthly_income) * 100.0, 1)
        if monthly_income > 0
        else 0.0
    )

    return {
        "monthly_savings": round(monthly_savings, 2),
        "yearly_savings": round(monthly_savings * 12, 2),
        "three_year_savings": round(monthly_savings * 36, 2),
        "projected_monthly_spend": round(projected_spend, 2),
        "current_savings_rate": analytics.get("savings_rate", 0.0),
        "new_savings_rate": new_savings_rate,
        "breakdown": breakdown,
    }


def _local_hinglish_voice_parse(
    transcript: str,
    group_names: List[str],
    expenses: List[Any],
    group_ledgers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    text = transcript.strip()
    lower = text.lower()
    today = date.today()

    # Check if it's a query first
    is_question = (
        "?" in text
        or any(
            kw in lower
            for kw in [
                "how much", "kitna", "kitne", "balance", "owe", "spent", "kharch",
                "total", "summary", "hisab", "batao", "show my",
            ]
        )
    ) and not any(kw in lower for kw in ["add ", "log ", "spent ", "paid ", "diye", "liya", "khareeda"])

    # Special case: "I spent 500 on fuel today" has "spent" as an action, not a question
    if re.search(r"(how much|kitna|kitne|what's my|what is my|balance in)", lower):
        is_question = True

    if is_question:
        for grp in group_ledgers:
            if grp["name"].lower() in lower:
                bal_parts = []
                for m in grp["members"]:
                    if abs(m["net_balance"]) > 1:
                        status = f"owed ₹{m['net_balance']:,.0f}" if m["net_balance"] > 0 else f"owes ₹{abs(m['net_balance']):,.0f}"
                        bal_parts.append(f"{m['name']} {status}")
                summary = ", ".join(bal_parts) if bal_parts else "everyone is settled up"
                return {
                    "intent": "query_group_balance",
                    "group_name": grp["name"],
                    "response_text": f"In {grp['name']}, total unsettled spend is ₹{grp['total_unsettled_spend']:,.0f}. Current status: {summary}.",
                    "llm_used": False,
                }

        # Category or overall monthly spend query
        current_ym = today.strftime("%Y-%m")
        matched_cat = None
        for cat in CATEGORIES:
            if cat.lower() in lower:
                matched_cat = cat
                break
        if not matched_cat and any(w in lower for w in ["khana", "chai", "dining"]):
            matched_cat = "Food"
        elif not matched_cat and any(w in lower for w in ["sabzi", "ration", "kirana"]):
            matched_cat = "Groceries"

        month_exps = [e for e in expenses if e.date[:7] == current_ym]
        if matched_cat:
            cat_sum = sum(float(e.amount) for e in month_exps if e.category == matched_cat)
            return {
                "intent": "query_spend",
                "category": matched_cat,
                "amount": round(cat_sum, 2),
                "response_text": f"This month you spent ₹{cat_sum:,.0f} on {matched_cat}.",
                "llm_used": False,
            }
        total_sum = sum(float(e.amount) for e in month_exps)
        return {
            "intent": "query_spend",
            "category": None,
            "amount": round(total_sum, 2),
            "response_text": f"Your total logged spend this month is ₹{total_sum:,.0f} across {len(month_exps)} transactions.",
            "llm_used": False,
        }

    # Expense logging parser (English + Hinglish)
    amount_match = re.search(r"(?:₹|rs\.?|rupees?|rupaye)?\s*(\d+(?:\.\d{1,2})?)", lower)
    amount = float(amount_match.group(1)) if amount_match else None

    parsed_date = today
    if any(w in lower for w in ["yesterday", "kal"]):
        parsed_date = today - timedelta(days=1)

    payment_mode = "UPI"
    if any(w in lower for w in ["cash", "nakad"]):
        payment_mode = "Cash"
    elif any(w in lower for w in ["card", "credit", "debit"]):
        payment_mode = "Card"

    matched_group = None
    for gname in group_names:
        if gname.lower() in lower:
            matched_group = gname
            break

    split_type = "equal" if matched_group or any(w in lower for w in ["split", "baant", "flat", "group", "shared"]) else "personal"

    # Clean note
    note_clean = re.sub(
        r"\b(add|log|spent|paid|rupees|rupaye|rs|for|on|today|aaj|kal|yesterday|ke liye|mein|me|se|diye|kiya|hai|please)\b",
        " ",
        lower,
    )
    if amount_match:
        note_clean = note_clean.replace(amount_match.group(1), " ")
    note_clean = re.sub(r"\s+", " ", note_clean).strip(" .,-")
    note = note_clean.title() if note_clean else text[:80]

    category = auto_categorize(text)

    if amount and amount > 0:
        target_label = f"in {matched_group} (split equally)" if matched_group else "as personal expense"
        response_text = f"Parsed ₹{amount:,.0f} for {category} via {payment_mode} on {parsed_date.isoformat()} {target_label}."
    else:
        response_text = "I couldn't catch the amount clearly. Try saying: 'Add 200 rupees for vegetables via UPI'."

    return {
        "intent": "log_expense",
        "amount": amount,
        "category": category,
        "date": parsed_date.isoformat(),
        "payment_mode": payment_mode,
        "group_name": matched_group,
        "split_type": split_type,
        "note": note,
        "response_text": response_text,
        "llm_used": False,
    }


async def parse_voice_command(
    transcript: str,
    group_names: List[str],
    expenses: List[Any],
    group_ledgers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    local_result = _local_hinglish_voice_parse(transcript, group_names, expenses, group_ledgers)

    if ANTHROPIC_API_KEY or OPENAI_API_KEY:
        sys_prompt = (
            "You are SpendWise Voice NLU for English + Hinglish commands. "
            f"Valid categories: {CATEGORIES}. Valid payment modes: ['UPI', 'Cash', 'Card']. "
            f"User's groups: {group_names}. Today's date: {date.today().isoformat()}. "
            "Return strict JSON with keys: intent ('log_expense' | 'query_spend' | 'query_group_balance'), "
            "amount (number or null), category (string or null), date ('YYYY-MM-DD'), "
            "payment_mode ('UPI'|'Cash'|'Card'), group_name (string or null), note (short clean description)."
        )
        llm_data = await _call_llm_json(sys_prompt, transcript)
        if llm_data and llm_data.get("intent") == "log_expense" and llm_data.get("amount"):
            cat = llm_data.get("category")
            if cat not in CATEGORIES:
                cat = auto_categorize(transcript)
            local_result.update({
                "intent": "log_expense",
                "amount": float(llm_data["amount"]),
                "category": cat,
                "date": str(llm_data.get("date") or date.today().isoformat())[:10],
                "payment_mode": llm_data.get("payment_mode") if llm_data.get("payment_mode") in ("UPI", "Cash", "Card") else local_result["payment_mode"],
                "group_name": llm_data.get("group_name") or local_result.get("group_name"),
                "note": str(llm_data.get("note") or local_result["note"])[:120],
                "llm_used": True,
            })
            target_label = f"in {local_result['group_name']}" if local_result.get("group_name") else "as personal expense"
            local_result["response_text"] = (
                f"Parsed ₹{local_result['amount']:,.0f} for {local_result['category']} "
                f"via {local_result['payment_mode']} {target_label}."
            )
    return local_result
