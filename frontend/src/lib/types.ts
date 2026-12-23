export const CATEGORIES = [
  "Food",
  "Travel",
  "Groceries",
  "Rent",
  "Utilities",
  "Entertainment",
  "Shopping",
  "Health",
  "Other",
] as const;

export const PAYMENT_MODES = ["UPI", "Cash", "Card"] as const;

export type Category = (typeof CATEGORIES)[number];
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface User {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  upi_id?: string | null;
  monthly_income: number;
  created_at: string;
}

export interface Expense {
  id: number;
  user_id: number;
  group_id: number | null;
  paid_by_member_id: number | null;
  paid_by_name: string | null;
  settlement_id: number | null;
  amount: number;
  category: string;
  date: string;
  split_type: "personal" | "equal" | "percentage" | "custom" | "itemized";
  split_details: {
    shares?: { member_id: number; amount: number }[];
    participant_ids?: number[];
    percentages?: Record<string, number>;
    amounts?: Record<string, number>;
    items?: { name: string; amount: number; member_ids: number[] }[];
  };
  payment_mode: string;
  note: string;
  source: string;
  created_at: string | null;
}

export interface GroupMember {
  id: number;
  name: string;
  upi_id?: string | null;
  is_owner: boolean;
}

export interface LedgerMemberBalance {
  member_id: number;
  name: string;
  upi_id?: string | null;
  is_owner: boolean;
  total_paid: number;
  total_share: number;
  net_balance: number;
}

export interface SimplifiedTransfer {
  from_member_id: number;
  from_name: string;
  to_member_id: number;
  to_name: string;
  to_upi_id?: string | null;
  amount: number;
  upi_link?: string | null;
}

export interface SettlementRecord {
  id: number;
  month: string;
  total_settled: number;
  transfers: SimplifiedTransfer[];
  status: string;
  settled_at: string | null;
}

export interface Group {
  id: number;
  name: string;
  description: string;
  created_at: string | null;
  members: GroupMember[];
  ledger: {
    total_unsettled_spend: number;
    unsettled_expense_count: number;
    members: LedgerMemberBalance[];
    simplified_transfers: SimplifiedTransfer[];
  };
  recent_expenses: Expense[];
  settlement_history: SettlementRecord[];
}

export interface RecurringRule {
  id: number;
  title: string;
  amount: number;
  category: string;
  payment_mode: string;
  frequency: "weekly" | "monthly" | "yearly";
  next_due_date: string;
  group_id: number | null;
  active: boolean;
  is_due: boolean;
}

export interface AIInsightsResponse {
  period: string;
  this_month_total: number;
  prev_month_total: number;
  monthly_income: number;
  monthly_surplus: number;
  savings_rate: number;
  top_category: string;
  top_category_amount: number;
  category_totals: Record<string, number>;
  payment_mode_totals: Record<string, number>;
  weekend_avg_daily: number;
  weekday_avg_daily: number;
  health_score: number;
  health_grade: string;
  patterns: string[];
  suggestions: string[];
  ai_summary: string;
  llm_mode: string;
  investment_ideas: { title: string; why: string; risk: string }[];
  disclaimer: string;
}

export interface WhatIfResponse {
  monthly_savings: number;
  yearly_savings: number;
  three_year_savings: number;
  projected_monthly_spend: number;
  current_savings_rate: number;
  new_savings_rate: number;
  breakdown: {
    category: string;
    current_monthly: number;
    cut_monthly: number;
    new_monthly: number;
    annual_saved: number;
  }[];
}

export interface VoiceParseResponse {
  intent: "log_expense" | "query_spend" | "query_group_balance";
  amount?: number | null;
  category?: string | null;
  date?: string | null;
  payment_mode?: string | null;
  group_name?: string | null;
  group_id?: number | null;
  split_type?: string | null;
  note?: string | null;
  response_text: string;
  llm_used: boolean;
}

export interface UpiDetectedItem {
  id: string;
  amount: number;
  date: string;
  note: string;
  upi_ref: string;
  payment_mode: string;
  category: string;
}

export interface AIChatMessage {
  role: "user" | "assistant";
  content: string;
  highlights?: string[];
  mode?: string;
}

export interface AIChatResponse {
  reply: string;
  mode: string;
  highlights: string[];
}

export interface PredictionMonthPoint {
  month: string;
  label: string;
  total: number;
  by_category: Record<string, number>;
}

export interface CategoryForecast {
  category: string;
  historical_avg: number;
  last_month: number;
  predicted_amount: number;
  budget_limit: number;
  will_exceed_budget: boolean;
  variance_vs_budget: number;
  pct_of_budget: number;
}

export interface MLPredictionsResponse {
  has_sufficient_data: boolean;
  historical_months: PredictionMonthPoint[];
  next_month: {
    month: string;
    label: string;
    predicted_total: number;
    confidence_low: number;
    confidence_high: number;
  };
  category_forecasts: CategoryForecast[];
  over_budget_categories: string[];
  total_budget: number;
  reliability: {
    level: "low" | "medium" | "high";
    score: number;
    months_analyzed: number;
    transactions_analyzed: number;
    note: string;
  };
  explanations: string[];
}

export interface ReceiptScanItem {
  name: string;
  amount: number;
}

export interface ReceiptScanResponse {
  scan_id: number;
  merchant: string;
  date: string;
  total_amount: number | null;
  items: ReceiptScanItem[];
  suggested_category: string;
  confidence: "high" | "medium" | "low";
  extraction_mode: string;
  warning: string;
  is_duplicate: boolean;
  duplicate_expense_id: number | null;
}
