from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(254), unique=True, index=True, nullable=False)
    phone = Column(String(24), unique=True, index=True, nullable=True)
    upi_id = Column(String(100), nullable=True)
    monthly_income = Column(Float, nullable=False, default=0.0)
    password_hash = Column(String(256), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    expenses = relationship("Expense", back_populates="user", cascade="all, delete-orphan")
    budgets = relationship("Budget", back_populates="user", cascade="all, delete-orphan")
    recurring_expenses = relationship(
        "RecurringExpense", back_populates="user", cascade="all, delete-orphan"
    )
    ai_insights = relationship("AIInsight", back_populates="user", cascade="all, delete-orphan")


class Group(Base):
    __tablename__ = "groups"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    description = Column(String(255), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    members = relationship("GroupMember", back_populates="group", cascade="all, delete-orphan")
    expenses = relationship("Expense", back_populates="group")
    settlements = relationship("Settlement", back_populates="group", cascade="all, delete-orphan")


class GroupMember(Base):
    __tablename__ = "group_members"

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(80), nullable=False)
    upi_id = Column(String(100), nullable=True)
    is_owner = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    group = relationship("Group", back_populates="members")


class Settlement(Base):
    __tablename__ = "settlements"

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    month = Column(String(20), nullable=False)
    transfers = Column(JSON, nullable=False, default=list)
    total_settled = Column(Float, nullable=False, default=0.0)
    status = Column(String(30), nullable=False, default="settled")
    settled_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    settled_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    group = relationship("Group", back_populates="settlements")


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True, index=True)
    paid_by_member_id = Column(Integer, ForeignKey("group_members.id", ondelete="SET NULL"), nullable=True)
    paid_by_name = Column(String(80), nullable=True)
    settlement_id = Column(Integer, ForeignKey("settlements.id", ondelete="SET NULL"), nullable=True, index=True)

    amount = Column(Float, nullable=False)
    category = Column(String(50), nullable=False, index=True)
    date = Column(String(10), nullable=False, index=True)
    split_type = Column(String(20), nullable=False, default="personal")
    split_details = Column(JSON, nullable=False, default=dict)
    payment_mode = Column(String(20), nullable=False, default="UPI")
    note = Column(String(255), nullable=False, default="")
    source = Column(String(20), nullable=False, default="manual")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="expenses")
    group = relationship("Group", back_populates="expenses")


class Budget(Base):
    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("user_id", "category", name="uq_user_budget_category"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(50), nullable=False)
    monthly_limit = Column(Float, nullable=False, default=0.0)

    user = relationship("User", back_populates="budgets")


class RecurringExpense(Base):
    __tablename__ = "recurring_expenses"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True)
    title = Column(String(120), nullable=False)
    amount = Column(Float, nullable=False)
    category = Column(String(50), nullable=False)
    payment_mode = Column(String(20), nullable=False, default="UPI")
    frequency = Column(String(20), nullable=False, default="monthly")
    next_due_date = Column(String(10), nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="recurring_expenses")


class AIInsight(Base):
    __tablename__ = "ai_insights"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period = Column(String(40), nullable=False)
    insight_text = Column(Text, nullable=False)
    type = Column(String(30), nullable=False)
    metadata_json = Column(JSON, nullable=False, default=dict)
    generated_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="ai_insights")


class ReceiptScan(Base):
    __tablename__ = "receipt_scans"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    image_hash = Column(String(64), nullable=False, index=True)
    filename = Column(String(255), nullable=False, default="")
    merchant = Column(String(120), nullable=False, default="")
    date = Column(String(10), nullable=False, default="")
    total_amount = Column(Float, nullable=True)
    suggested_category = Column(String(50), nullable=False, default="Other")
    items_json = Column(JSON, nullable=False, default=list)
    confidence = Column(String(20), nullable=False, default="low")
    extraction_mode = Column(String(40), nullable=False, default="local_fallback")
    status = Column(String(20), nullable=False, default="pending")
    expense_id = Column(Integer, ForeignKey("expenses.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
