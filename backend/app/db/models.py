"""SQLAlchemy models for CartPulse AI with pgvector support."""

from __future__ import annotations

from datetime import datetime
from typing import Optional
from uuid import uuid4

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Enum as SQLEnum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Seller(Base):
    """Multi-tenant seller/workspace."""

    __tablename__ = "sellers"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    shopify_domain: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True)
    shopify_access_token: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    shopify_scopes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    clerk_user_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    products: Mapped[list["Product"]] = relationship(back_populates="seller", cascade="all, delete-orphan")
    signals: Mapped[list["ShopperSignal"]] = relationship(back_populates="seller", cascade="all, delete-orphan")
    campaigns: Mapped[list["Campaign"]] = relationship(back_populates="seller", cascade="all, delete-orphan")
    embeddings: Mapped[list["Embedding"]] = relationship(back_populates="seller", cascade="all, delete-orphan")


class Product(Base):
    """Catalog product with vector embedding."""

    __tablename__ = "products"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    sku: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    sub_niche: Mapped[str] = mapped_column(String(128), nullable=True)
    price_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    rating: Mapped[float] = mapped_column(default=0.0)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    highlights: Mapped[str] = mapped_column(Text, nullable=True)
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(768), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    seller: Mapped["Seller"] = relationship(back_populates="products")

    __table_args__ = (
        UniqueConstraint("seller_id", "sku", name="uq_seller_sku"),
        Index("ix_products_category_price", "category", "price_inr"),
        Index("ix_products_stock_active", "stock", "is_active"),
    )


class ShopperSignal(Base):
    """Shopper signal (review, search, cart_exit, DM, etc.) with vector embedding."""

    __tablename__ = "shopper_signals"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(64), nullable=False)  # original ID from source
    source: Mapped[str] = mapped_column(
        SQLEnum("search_query", "review", "cart_exit", "instagram_dm", "whatsapp_inquiry", name="signal_source"),
        nullable=False,
        index=True,
    )
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    sub_niche: Mapped[str] = mapped_column(String(128), nullable=True)
    region: Mapped[str] = mapped_column(String(128), nullable=True)
    price_bucket: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(768), nullable=True)
    simulated: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    planted_segment: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    seller: Mapped["Seller"] = relationship(back_populates="signals")

    __table_args__ = (
        UniqueConstraint("seller_id", "external_id", name="uq_seller_signal_ext"),
        Index("ix_signals_seller_source_category", "seller_id", "source", "category"),
        Index("ix_signals_simulated_planted", "simulated", "planted_segment"),
    )


class Persona(Base):
    """Discovered persona cluster."""

    __tablename__ = "personas"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    cluster_id: Mapped[int] = mapped_column(Integer, nullable=False)
    persona_name: Mapped[str] = mapped_column(String(128), nullable=False)
    tagline: Mapped[str] = mapped_column(Text, nullable=True)
    signal_count: Mapped[int] = mapped_column(Integer, default=0)
    share_pct: Mapped[float] = mapped_column(default=0.0)
    top_keywords: Mapped[list[str]] = mapped_column(JSON, default=list)
    pain_points: Mapped[list[str]] = mapped_column(JSON, default=list)
    buying_triggers: Mapped[list[str]] = mapped_column(JSON, default=list)
    dominant_price_bucket: Mapped[str] = mapped_column(String(32), nullable=True)
    centroid_2d: Mapped[list[float]] = mapped_column(JSON, default=list)  # [x, y]
    sample_signals: Mapped[list[str]] = mapped_column(JSON, default=list)
    ad_kit: Mapped[dict] = mapped_column(JSON, default=dict)
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(768), nullable=True)
    discovery_run_id: Mapped[Optional[UUID]] = mapped_column(UUID(as_uuid=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    seller: Mapped["Seller"] = relationship()

    __table_args__ = (
        UniqueConstraint("seller_id", "cluster_id", "discovery_run_id", name="uq_seller_persona_run"),
    )


class DiscoveryRun(Base):
    """Record of a persona discovery pipeline run."""

    __tablename__ = "discovery_runs"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    domain: Mapped[str] = mapped_column(String(64), nullable=True)
    sub_niche: Mapped[str] = mapped_column(String(64), nullable=True)
    custom_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cluster_dim: Mapped[int] = mapped_column(Integer, default=8)
    k_min: Mapped[int] = mapped_column(Integer, default=3)
    k_max: Mapped[int] = mapped_column(Integer, default=8)
    use_gemini: Mapped[bool] = mapped_column(Boolean, default=True)
    total_signals: Mapped[int] = mapped_column(Integer, default=0)
    best_k: Mapped[int] = mapped_column(Integer, default=0)
    best_silhouette_score: Mapped[float] = mapped_column(default=0.0)
    gmm_bic: Mapped[float] = mapped_column(default=0.0)
    k_diagnostics: Mapped[list[dict]] = mapped_column(JSON, default=list)
    embedding_backend: Mapped[str] = mapped_column(String(64), nullable=True)
    naming_backend: Mapped[str] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(
        SQLEnum("pending", "running", "completed", "failed", name="discovery_status"),
        default="pending",
    )
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships
    seller: Mapped["Seller"] = relationship()


class Campaign(Base):
    """Launched ad campaign with UTM tracking."""

    __tablename__ = "campaigns"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    persona_id: Mapped[Optional[UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("personas.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    headline: Mapped[str] = mapped_column(Text, nullable=True)
    utm_source: Mapped[str] = mapped_column(String(64), default="meta")
    utm_medium: Mapped[str] = mapped_column(String(64), default="social")
    utm_campaign: Mapped[str] = mapped_column(String(128), nullable=False)
    utm_content: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    utm_term: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(
        SQLEnum("draft", "launched", "paused", "completed", name="campaign_status"),
        default="draft",
    )
    budget_inr: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    geo_targeting: Mapped[list[str]] = mapped_column(JSON, default=list)
    geo_exclusions: Mapped[list[str]] = mapped_column(JSON, default=list)
    launched_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AnalyticsEvent(Base):
    """Click, view, cart-add, purchase events for ROAS attribution."""

    __tablename__ = "analytics_events"

    id: Mapped[BigInteger] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    campaign_id: Mapped[Optional[UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True, index=True)
    persona_id: Mapped[Optional[UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("personas.id", ondelete="SET NULL"), nullable=True, index=True)
    event_type: Mapped[str] = mapped_column(
        SQLEnum("click", "view", "cart_add", "purchase", "demo_checkout", name="event_type"),
        nullable=False,
        index=True,
    )
    product_sku: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    utm_source: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    utm_medium: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    utm_campaign: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    utm_content: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    utm_term: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    revenue_inr: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    session_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    user_agent: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)  # hashed for privacy
    properties: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)

    __table_args__ = (
        Index("ix_analytics_seller_event_created", "seller_id", "event_type", "created_at"),
        Index("ix_analytics_campaign_created", "campaign_id", "created_at"),
        Index("ix_analytics_session_created", "session_id", "created_at"),
    )


class Embedding(Base):
    """Separate embedding table for flexible vector search across entities."""

    __tablename__ = "embeddings"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), index=True)
    entity_type: Mapped[str] = mapped_column(
        SQLEnum("product", "signal", "persona", "review", name="embedding_entity"),
        nullable=False,
        index=True,
    )
    entity_id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    vector: Mapped[list[float]] = mapped_column(Vector(768), nullable=False)
    model: Mapped[str] = mapped_column(String(64), nullable=False)  # e.g., "gemini-embedding-001"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("entity_type", "entity_id", name="uq_embedding_entity"),
        Index("ix_embeddings_seller_type", "seller_id", "entity_type"),
    )


class RateLimit(Base):
    """Rate limiting for external API calls (Gemini, Shopify, Meta, etc.)."""

    __tablename__ = "rate_limits"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    seller_id: Mapped[Optional[UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("sellers.id", ondelete="CASCADE"), nullable=True, index=True)
    key: Mapped[str] = mapped_column(String(128), nullable=False, index=True)  # e.g., "gemini:embed", "shopify:products"
    count: Mapped[int] = mapped_column(Integer, default=0)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    window_seconds: Mapped[int] = mapped_column(Integer, default=60)
    max_requests: Mapped[int] = mapped_column(Integer, default=45)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("seller_id", "key", name="uq_seller_rate_limit"),
    )