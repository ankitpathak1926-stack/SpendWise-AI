from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class CaptchaResponse(BaseModel):
    captcha_token: str
    svg_data_uri: str


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=254)
    phone: Optional[str] = Field(default=None, max_length=24)
    upi_id: Optional[str] = Field(default=None, max_length=100)
    monthly_income: float = Field(default=0.0, ge=0)
    password: str = Field(..., min_length=6, max_length=128)
    captcha_token: str
    captcha_answer: str


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=6, max_length=128)
    captcha_token: str
    captcha_answer: str


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=24)
    upi_id: Optional[str] = Field(default=None, max_length=100)
    monthly_income: Optional[float] = Field(default=None, ge=0)


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    phone: Optional[str] = None
    upi_id: Optional[str] = None
    monthly_income: float = 0.0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class ExpenseCreateRequest(BaseModel):
    amount: float = Field(..., gt=0)
    category: Optional[str] = None
    date: str = Field(..., min_length=10, max_length=10)
    payment_mode: str = Field(default="UPI")
    note: str = Field(default="", max_length=255)
    source: str = Field(default="manual")
    group_id: Optional[int] = None
    paid_by_member_id: Optional[int] = None
    split_type: str = Field(default="personal")
    split_details: Dict[str, Any] = Field(default_factory=dict)


class ExpenseUpdateRequest(BaseModel):
    amount: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = None
    date: Optional[str] = Field(default=None, min_length=10, max_length=10)
    payment_mode: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=255)
    paid_by_member_id: Optional[int] = None
    split_type: Optional[str] = None
    split_details: Optional[Dict[str, Any]] = None


class GroupMemberInput(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    upi_id: Optional[str] = Field(default=None, max_length=100)


class GroupCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: Optional[str] = Field(default="", max_length=255)
    members: List[GroupMemberInput] = Field(default_factory=list)


class GroupMemberAddRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    upi_id: Optional[str] = Field(default=None, max_length=100)


class BudgetUpsertRequest(BaseModel):
    budgets: Dict[str, float]


class RecurringCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    amount: float = Field(..., gt=0)
    category: str = Field(..., min_length=2, max_length=50)
    payment_mode: str = Field(default="UPI")
    frequency: str = Field(default="monthly")
    next_due_date: str = Field(..., min_length=10, max_length=10)
    group_id: Optional[int] = None


class WhatIfRequest(BaseModel):
    cuts: Dict[str, float] = Field(default_factory=dict)


class VoiceParseRequest(BaseModel):
    transcript: str = Field(..., min_length=2, max_length=500)


class UpiImportItem(BaseModel):
    amount: float = Field(..., gt=0)
    category: str
    date: str
    note: str
    payment_mode: str = "UPI"
    group_id: Optional[int] = None


class UpiImportRequest(BaseModel):
    items: List[UpiImportItem]


# ---------------------------------------------------------------------------
# AI Upgrade Schemas (Chatbot, ML Predictions, Receipt Scanner)
# ---------------------------------------------------------------------------


class ChatHistoryMessage(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=2000)


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    history: List[ChatHistoryMessage] = Field(default_factory=list, max_length=12)


class ReceiptItemOut(BaseModel):
    name: str
    amount: float


class ReceiptConfirmRequest(BaseModel):
    scan_id: int
    merchant: str = Field(..., min_length=1, max_length=120)
    amount: float = Field(..., gt=0)
    category: str = Field(..., min_length=2, max_length=50)
    date: str = Field(..., min_length=10, max_length=10)
    payment_mode: str = Field(default="UPI")
    note: str = Field(default="", max_length=255)
    group_id: Optional[int] = None
    allow_duplicate: bool = Field(default=False)
