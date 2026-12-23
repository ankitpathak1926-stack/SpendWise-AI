from datetime import date, datetime
from typing import Any, Dict, List

import numpy as np
from sklearn.linear_model import Ridge

from .finance import CATEGORIES


def _next_month_str(ym: str) -> str:
    year, month = map(int, ym.split("-"))
    month += 1
    if month > 12:
        month = 1
        year += 1
    return f"{year:04d}-{month:02d}"


def _format_month_label(ym: str) -> str:
    try:
        dt = datetime.strptime(f"{ym}-01", "%Y-%m-%d")
        return dt.strftime("%b %Y")
    except Exception:
        return ym


def build_expense_predictions(
    expenses: List[Any],
    budgets: Dict[str, float],
) -> Dict[str, Any]:
    monthly_totals: Dict[str, float] = {}
    monthly_cat_totals: Dict[str, Dict[str, float]] = {}

    for exp in expenses:
        ym = str(exp.date)[:7]
        amt = float(exp.amount)
        cat = exp.category if exp.category in CATEGORIES else "Other"
        monthly_totals[ym] = monthly_totals.get(ym, 0.0) + amt
        if ym not in monthly_cat_totals:
            monthly_cat_totals[ym] = {}
        monthly_cat_totals[ym][cat] = monthly_cat_totals[ym].get(cat, 0.0) + amt

    sorted_months = sorted(monthly_totals.keys())[-12:]
    current_ym = date.today().strftime("%Y-%m")
    target_ym = _next_month_str(sorted_months[-1] if sorted_months else current_ym)
    if target_ym <= current_ym:
        target_ym = _next_month_str(current_ym)

    historical_months = [
        {
            "month": ym,
            "label": _format_month_label(ym),
            "total": round(monthly_totals[ym], 2),
            "by_category": {k: round(v, 2) for k, v in monthly_cat_totals[ym].items()},
        }
        for ym in sorted_months
    ]

    n_months = len(sorted_months)
    n_tx = len(expenses)

    if n_months == 0:
        return {
            "has_sufficient_data": False,
            "historical_months": [],
            "next_month": {
                "month": target_ym,
                "label": _format_month_label(target_ym),
                "predicted_total": 0.0,
                "confidence_low": 0.0,
                "confidence_high": 0.0,
            },
            "category_forecasts": [],
            "over_budget_categories": [],
            "total_budget": round(sum(v for v in budgets.values() if v > 0), 2),
            "reliability": {
                "level": "low",
                "score": 10,
                "months_analyzed": 0,
                "transactions_analyzed": 0,
                "note": "No historical expenses found. Log expenses to enable ML forecasting.",
            },
            "explanations": [
                "Not enough transaction history yet to run Scikit-learn trend regression.",
            ],
        }

    totals_arr = np.array([monthly_totals[ym] for ym in sorted_months], dtype=float)

    if n_months >= 3:
        X = np.arange(n_months).reshape(-1, 1)
        model = Ridge(alpha=1.0)
        model.fit(X, totals_arr)
        raw_pred = float(model.predict(np.array([[n_months]]))[0])
        # Blend regression with recent mean to avoid extreme extrapolation
        recent_mean = float(np.mean(totals_arr[-3:]))
        predicted_total = max(0.0, round(0.65 * raw_pred + 0.35 * recent_mean, 2))
        std_dev = float(np.std(totals_arr))
    elif n_months == 2:
        predicted_total = max(0.0, round(0.6 * totals_arr[-1] + 0.4 * totals_arr[-2], 2))
        std_dev = float(np.std(totals_arr))
    else:
        predicted_total = max(0.0, round(float(totals_arr[0]), 2))
        std_dev = round(predicted_total * 0.15, 2)

    margin = round(max(std_dev, predicted_total * 0.08), 2)
    confidence_low = max(0.0, round(predicted_total - margin, 2))
    confidence_high = round(predicted_total + margin, 2)

    # Category-wise ML forecast
    category_forecasts = []
    raw_cat_preds: Dict[str, float] = {}
    for cat in CATEGORIES:
        series = [monthly_cat_totals[ym].get(cat, 0.0) for ym in sorted_months]
        if sum(series) == 0 and budgets.get(cat, 0.0) <= 0:
            continue
        hist_avg = float(np.mean(series))
        last_val = float(series[-1])
        if n_months >= 3 and sum(1 for v in series if v > 0) >= 2:
            X_cat = np.arange(n_months).reshape(-1, 1)
            cat_model = Ridge(alpha=1.5)
            cat_model.fit(X_cat, np.array(series, dtype=float))
            cat_pred = float(cat_model.predict(np.array([[n_months]]))[0])
            cat_pred = max(0.0, 0.6 * cat_pred + 0.4 * hist_avg)
        elif n_months == 2:
            cat_pred = 0.6 * series[-1] + 0.4 * series[-2]
        else:
            cat_pred = series[-1]
        raw_cat_preds[cat] = max(0.0, round(cat_pred, 2))

    # Align category sum reasonably with predicted_total when categories exist
    cat_sum = sum(raw_cat_preds.values())
    scale = (predicted_total / cat_sum) if (cat_sum > 0 and predicted_total > 0) else 1.0

    over_budget_categories = []
    for cat, raw_val in raw_cat_preds.items():
        pred_amt = round(raw_val * scale, 2)
        series = [monthly_cat_totals[ym].get(cat, 0.0) for ym in sorted_months]
        hist_avg = round(float(np.mean(series)), 2)
        last_val = round(float(series[-1]), 2)
        limit = round(float(budgets.get(cat, 0.0)), 2)
        will_exceed = bool(limit > 0 and pred_amt > limit)
        pct_of_budget = round((pred_amt / limit) * 100.0, 1) if limit > 0 else 0.0
        if will_exceed:
            over_budget_categories.append(cat)

        category_forecasts.append({
            "category": cat,
            "historical_avg": hist_avg,
            "last_month": last_val,
            "predicted_amount": pred_amt,
            "budget_limit": limit,
            "will_exceed_budget": will_exceed,
            "variance_vs_budget": round(pred_amt - limit, 2) if limit > 0 else 0.0,
            "pct_of_budget": pct_of_budget,
        })

    category_forecasts.sort(key=lambda x: x["predicted_amount"], reverse=True)

    # Reliability scoring
    if n_months >= 4 and n_tx >= 15:
        rel_level, rel_score = "high", min(92, 70 + n_months * 2)
        rel_note = f"Based on {n_months} months and {n_tx} transactions using Scikit-learn Ridge regression."
    elif n_months >= 2 and n_tx >= 5:
        rel_level, rel_score = "medium", 55 + n_months * 5
        rel_note = f"Moderate confidence: {n_months} months of history analyzed. More months will improve trend accuracy."
    else:
        rel_level, rel_score = "low", 30
        rel_note = (
            f"Limited history ({n_months} month, {n_tx} transactions). "
            "Treat this forecast as a baseline estimate until 2–3+ months of data are recorded."
        )

    explanations = [
        rel_note,
        f"Predicted total for {_format_month_label(target_ym)} is ₹{predicted_total:,.0f} (expected range ₹{confidence_low:,.0f} – ₹{confidence_high:,.0f}).",
    ]
    if n_months >= 2:
        trend_diff = predicted_total - float(totals_arr[-1])
        if abs(trend_diff) >= 100:
            explanations.append(
                f"Projected spend is ₹{abs(trend_diff):,.0f} {'higher' if trend_diff > 0 else 'lower'} than your most recent month (₹{totals_arr[-1]:,.0f})."
            )
    if over_budget_categories:
        explanations.append(
            f"Budget alert: {', '.join(over_budget_categories)} {'is' if len(over_budget_categories) == 1 else 'are'} projected to exceed monthly budget limits."
        )

    return {
        "has_sufficient_data": bool(n_months >= 2),
        "historical_months": historical_months,
        "next_month": {
            "month": target_ym,
            "label": _format_month_label(target_ym),
            "predicted_total": float(predicted_total),
            "confidence_low": float(confidence_low),
            "confidence_high": float(confidence_high),
        },
        "category_forecasts": category_forecasts,
        "over_budget_categories": over_budget_categories,
        "total_budget": round(sum(v for v in budgets.values() if v > 0), 2),
        "reliability": {
            "level": rel_level,
            "score": rel_score,
            "months_analyzed": n_months,
            "transactions_analyzed": n_tx,
            "note": rel_note,
        },
        "explanations": explanations,
    }
