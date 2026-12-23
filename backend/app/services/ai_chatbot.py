import json
import re
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

import httpx

from ..config import ANTHROPIC_API_KEY, GEMINI_API_KEY, LLM_MODEL, LLM_PROVIDER, OPENAI_API_KEY
from .ai_engine import compute_spending_analytics


def _build_financial_context(
    user_name: str,
    monthly_income: float,
    expenses: List[Any],
    budgets: Dict[str, float],
) -> Dict[str, Any]:
    analytics = compute_spending_analytics(expenses, monthly_income, budgets)
    today = date.today()
    current_ym = today.strftime("%Y-%m")
    prev_ym = (today.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")

    prev_month_by_cat: Dict[str, float] = {}
    for exp in expenses:
        if exp.date[:7] == prev_ym:
            prev_month_by_cat[exp.category] = prev_month_by_cat.get(exp.category, 0.0) + float(exp.amount)

    budget_status = []
    for cat, limit in budgets.items():
        if limit > 0:
            spent = analytics["category_totals"].get(cat, 0.0)
            budget_status.append({
                "category": cat,
                "limit": round(limit, 2),
                "spent": round(spent, 2),
                "remaining": round(limit - spent, 2),
                "exceeded": spent > limit,
            })

    sorted_cats = sorted(analytics["category_totals"].items(), key=lambda x: x[1], reverse=True)
    recent_expenses = [
        {
            "date": e.date,
            "category": e.category,
            "amount": round(float(e.amount), 2),
            "note": e.note,
            "mode": e.payment_mode,
        }
        for e in sorted(expenses, key=lambda x: (x.date, x.id), reverse=True)[:10]
    ]

    return {
        "user_name": user_name.split()[0] if user_name else "User",
        "current_month": current_ym,
        "previous_month": prev_ym,
        "this_month_total": analytics["this_month_total"],
        "prev_month_total": analytics["prev_month_total"],
        "monthly_income": analytics["monthly_income"],
        "monthly_surplus": analytics["monthly_surplus"],
        "savings_rate": analytics["savings_rate"],
        "top_category": analytics["top_category"],
        "top_category_amount": analytics["top_category_amount"],
        "category_totals": dict(sorted_cats),
        "prev_month_by_cat": {k: round(v, 2) for k, v in prev_month_by_cat.items()},
        "budget_status": budget_status,
        "total_budget": round(sum(v for v in budgets.values() if v > 0), 2),
        "recent_expenses": recent_expenses,
    }


def _detect_hinglish(text: str) -> bool:
    lower = text.lower()
    hindi_markers = [
        "kitna", "kitne", "kya", "kaise", "kyu", "kyon", "mahine", "mahina",
        "kharch", "kharcha", "bachau", "bachat", "paisa", "paise", "rupaye",
        "sabse", "zyada", "jyada", "kam", "mera", "meri", "mere", "batao",
        "karu", "karna", "ho raha", "pichle", "agle", "hisab",
    ]
    return any(w in lower for w in hindi_markers)


def _local_chatbot_reply(message: str, ctx: Dict[str, Any], history: List[Dict[str, str]]) -> Dict[str, Any]:
    lower = message.lower().strip()
    is_hinglish = _detect_hinglish(lower)
    this_total = ctx["this_month_total"]
    prev_total = ctx["prev_month_total"]
    top_cat = ctx["top_category"]
    top_amt = ctx["top_category_amount"]
    total_budget = ctx["total_budget"]
    over_budgets = [b for b in ctx["budget_status"] if b["exceeded"]]

    # 1. Saving target plan (e.g., "How can I save ₹5,000 next month?" or "5000 kaise bachau")
    save_match = re.search(r"(?:save|bacha\w*|target)\s*(?:rs\.?|inr|₹)?\s*([\d,]+)", lower)
    if save_match or any(k in lower for k in ["save ", "saving", "bachau", "bachat", "cut"]):
        target = 5000.0
        if save_match:
            try:
                target = max(500.0, float(save_match.group(1).replace(",", "")))
            except ValueError:
                target = 5000.0

        discretionary = [
            (cat, amt)
            for cat, amt in ctx["category_totals"].items()
            if cat in ("Food", "Entertainment", "Shopping", "Travel", "Groceries", "Other") and amt > 0
        ]
        discretionary.sort(key=lambda x: x[1], reverse=True)

        if not discretionary:
            reply = (
                f"Is mahine abhi tak koi discretionary expense record nahi hua hai. Regular expenses log karein taaki main ₹{target:,.0f} saving plan bana sakoon."
                if is_hinglish
                else f"You don't have enough expenses logged this month yet to build a ₹{target:,.0f} saving plan. Log your daily spends first."
            )
            return {"reply": reply, "mode": "local_fallback", "highlights": []}

        plan_lines = []
        remaining_target = target
        for cat, amt in discretionary[:3]:
            cut = min(round(amt * 0.25, -1), remaining_target)
            cut = max(200.0, cut) if amt >= 400 else round(amt * 0.2, 0)
            if cut > 0:
                plan_lines.append(f"• {cat}: trim ₹{cut:,.0f} (from ₹{amt:,.0f} → ₹{max(0.0, amt - cut):,.0f})")
                remaining_target = max(0.0, remaining_target - cut)

        if is_hinglish:
            reply = (
                f"Agle mahine ₹{target:,.0f} bachane ke liye aap apni top discretionary categories me yeh cuts kar sakte hain:\n"
                + "\n".join(plan_lines)
            )
        else:
            reply = (
                f"To save ₹{target:,.0f} next month, here is a realistic cutback plan based on your current spending:\n"
                + "\n".join(plan_lines)
            )
        return {
            "reply": reply,
            "mode": "local_fallback",
            "highlights": [f"Target: ₹{target:,.0f}/mo", f"Top category: {top_cat} (₹{top_amt:,.0f})"],
        }

    # 2. Compare last two months
    if any(k in lower for k in ["compare", "last two", "previous month", "last month", "pichle", "comparison"]):
        diff = this_total - prev_total
        pct = (diff / prev_total * 100.0) if prev_total > 0 else 0.0
        direction = "higher" if diff > 0 else "lower"
        if is_hinglish:
            reply = (
                f"Is mahine ({ctx['current_month']}) aapne ₹{this_total:,.0f} kharch kiye hain, "
                f"jabki pichle mahine ({ctx['previous_month']}) ₹{prev_total:,.0f} kharch hue the. "
                + (
                    f"Yeh pichle mahine se ₹{abs(diff):,.0f} ({abs(pct):.1f}%) {'zyada' if diff > 0 else 'kam'} hai."
                    if prev_total > 0
                    else "Pichle mahine ka data kam hai, isliye full comparison ke liye dono mahine ke expenses zaroori hain."
                )
            )
        else:
            reply = (
                f"This month ({ctx['current_month']}) you spent ₹{this_total:,.0f}, compared to ₹{prev_total:,.0f} last month ({ctx['previous_month']}). "
                + (
                    f"That is ₹{abs(diff):,.0f} ({abs(pct):.1f}%) {direction} than last month."
                    if prev_total > 0
                    else "Last month has no recorded expenses yet for a percentage comparison."
                )
            )
        return {
            "reply": reply,
            "mode": "local_fallback",
            "highlights": [
                f"This month: ₹{this_total:,.0f}",
                f"Last month: ₹{prev_total:,.0f}",
            ],
        }

    # 3. Budget status
    if any(k in lower for k in ["budget", "exceed", "limit", "over", "cross"]):
        if total_budget <= 0:
            reply = (
                "Aapne abhi tak monthly category budgets set nahi kiye hain. 'Budgets & Bills' tab me jaakar limits set karein."
                if is_hinglish
                else "You haven't set category budgets yet. Visit the 'Budgets & Bills' tab to set monthly limits."
            )
            return {"reply": reply, "mode": "local_fallback", "highlights": []}

        pct_used = round((this_total / total_budget) * 100.0, 1)
        if over_budgets:
            names = ", ".join(f"{b['category']} (+₹{abs(b['remaining']):,.0f})" for b in over_budgets)
            reply = (
                f"Haan, aapne total budget (₹{total_budget:,.0f}) ka {pct_used}% use kar liya hai. Yeh categories limit cross kar chuki hain: {names}."
                if is_hinglish
                else f"Yes, you are exceeding your budget in: {names}. Overall you've used {pct_used}% of your ₹{total_budget:,.0f} total monthly budget."
            )
        else:
            reply = (
                f"Abhi aap safe zone me hain! Aapne ₹{total_budget:,.0f} budget me se ₹{this_total:,.0f} ({pct_used}%) kharch kiya hai."
                if is_hinglish
                else f"You are within budget! You've spent ₹{this_total:,.0f} ({pct_used}%) of your ₹{total_budget:,.0f} total monthly budget."
            )
        return {
            "reply": reply,
            "mode": "local_fallback",
            "highlights": [f"Budget used: {pct_used}%", f"Over-budget categories: {len(over_budgets)}"],
        }

    # 4. Highest spending category
    if any(k in lower for k in ["highest", "most", "top category", "sabse zyada", "sabse jyada", "kis category"]):
        if this_total <= 0:
            reply = "No expenses logged this month yet." if not is_hinglish else "Is mahine abhi tak koi expense log nahi hua hai."
            return {"reply": reply, "mode": "local_fallback", "highlights": []}
        share = round((top_amt / this_total) * 100.0, 1)
        reply = (
            f"Is mahine sabse zyada kharch **{top_cat}** me hua hai: ₹{top_amt:,.0f} (total spend ka {share}%)."
            if is_hinglish
            else f"Your highest spending category this month is **{top_cat}** at ₹{top_amt:,.0f} ({share}% of your total spend)."
        )
        return {
            "reply": reply,
            "mode": "local_fallback",
            "highlights": [f"Top: {top_cat}", f"Amount: ₹{top_amt:,.0f} ({share}%)"],
        }

    # 5. Monthly total / general summary (including "how much did I spend")
    if is_hinglish:
        reply = (
            f"Namaste {ctx['user_name']}! Is mahine ({ctx['current_month']}) aapne total ₹{this_total:,.0f} kharch kiye hain. "
            f"Sabse zyada kharch {top_cat} (₹{top_amt:,.0f}) me hua hai. "
            + (
                f"Aapki monthly income ₹{ctx['monthly_income']:,.0f} ke hisab se savings rate {ctx['savings_rate']}% hai."
                if ctx["monthly_income"] > 0
                else "Apni monthly income Profile me add karein taaki savings rate calculate ho sake."
            )
        )
    else:
        reply = (
            f"Hi {ctx['user_name']}, you have spent ₹{this_total:,.0f} so far in {ctx['current_month']}. "
            f"Your top category is {top_cat} (₹{top_amt:,.0f}). "
            + (
                f"With your ₹{ctx['monthly_income']:,.0f} income, your current savings rate is {ctx['savings_rate']}%."
                if ctx["monthly_income"] > 0
                else "Add your monthly income in Profile to track your savings rate."
            )
        )
    return {
        "reply": reply,
        "mode": "local_fallback",
        "highlights": [
            f"Spent: ₹{this_total:,.0f}",
            f"Top: {top_cat} (₹{top_amt:,.0f})",
        ],
    }


async def _call_chat_llm(
    message: str,
    ctx: Dict[str, Any],
    history: List[Dict[str, str]],
) -> Optional[str]:
    system_prompt = (
        "You are SpendWise AI Assistant, a helpful, concise personal finance advisor for an Indian user. "
        "Always answer strictly using the user's actual financial data provided below. "
        "Use ₹ (INR) formatting. Support English, Hindi, and Hinglish naturally matching the user's language. "
        "Never fabricate numbers not present in the context. Keep responses clear and actionable.\n\n"
        f"USER FINANCIAL DATA:\n{json.dumps(ctx)}"
    )

    messages = [{"role": m["role"], "content": m["content"]} for m in history[-8:]]
    messages.append({"role": "user", "content": message})

    try:
        async with httpx.AsyncClient(timeout=18.0) as client:
            if LLM_PROVIDER == "gemini" and GEMINI_API_KEY:
                model = LLM_MODEL or "gemini-2.0-flash"
                gemini_contents = [
                    {"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]}
                    for m in messages
                ]
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={GEMINI_API_KEY}",
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": gemini_contents,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                    text = "".join(p.get("text", "") for p in parts).strip()
                    if text:
                        return text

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
                        "max_tokens": 600,
                        "system": system_prompt,
                        "messages": messages,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = "".join(
                        blk.get("text", "") for blk in data.get("content", []) if blk.get("type") == "text"
                    ).strip()
                    if text:
                        return text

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
                        "messages": [{"role": "system", "content": system_prompt}, *messages],
                        "max_tokens": 600,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = data["choices"][0]["message"]["content"].strip()
                    if text:
                        return text
    except Exception:
        return None
    return None


async def generate_chatbot_response(
    user_name: str,
    monthly_income: float,
    expenses: List[Any],
    budgets: Dict[str, float],
    message: str,
    history: List[Dict[str, str]],
) -> Dict[str, Any]:
    ctx = _build_financial_context(user_name, monthly_income, expenses, budgets)
    llm_reply = await _call_chat_llm(message, ctx, history)
    if llm_reply:
        return {
            "reply": llm_reply,
            "mode": "external_llm",
            "highlights": [
                f"This month: ₹{ctx['this_month_total']:,.0f}",
                f"Top: {ctx['top_category']} (₹{ctx['top_category_amount']:,.0f})",
            ],
        }
    return _local_chatbot_reply(message, ctx, history)
