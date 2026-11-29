"""Initial schema for CartPulse AI with pgvector.

Revision ID: 001_initial_schema
Revises:
Create Date: 2026-11-29
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

# Revision identifiers
revision = "001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Enable pgvector extension
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    # sellers
    op.create_table(
        "sellers",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("shopify_domain", sa.String(255), nullable=True, unique=True),
        sa.Column("shopify_access_token", sa.Text, nullable=True),
        sa.Column("shopify_scopes", sa.Text, nullable=True),
        sa.Column("clerk_user_id", sa.String(255), nullable=True, unique=True),
        sa.Column("is_active", sa.Boolean, default=True, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_index("ix_sellers_email", "sellers", ["email"])
    op.create_index("ix_sellers_clerk_user_id", "sellers", ["clerk_user_id"])

    # products
    op.create_table(
        "products",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sku", sa.String(64), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("sub_niche", sa.String(128), nullable=True),
        sa.Column("price_inr", sa.Integer, nullable=False),
        sa.Column("stock", sa.Integer, default=0, nullable=False),
        sa.Column("rating", sa.Float, default=0.0, nullable=False),
        sa.Column("tags", sa.JSON, default=list, nullable=False),
        sa.Column("highlights", sa.Text, nullable=True),
        sa.Column("embedding", sa.dialects.postgresql.VECTOR(768), nullable=True),
        sa.Column("is_active", sa.Boolean, default=True, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_unique_constraint("uq_seller_sku", "products", ["seller_id", "sku"])
    op.create_index("ix_products_seller_id", "products", ["seller_id"])
    op.create_index("ix_products_category", "products", ["category"])
    op.create_index("ix_products_category_price", "products", ["category", "price_inr"])
    op.create_index("ix_products_stock_active", "products", ["stock", "is_active"])

    # shopper_signals
    op.create_table(
        "shopper_signals",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("external_id", sa.String(64), nullable=False),
        sa.Column("source", sa.Enum("search_query", "review", "cart_exit", "instagram_dm", "whatsapp_inquiry", name="signal_source"), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("sub_niche", sa.String(128), nullable=True),
        sa.Column("region", sa.String(128), nullable=True),
        sa.Column("price_bucket", sa.String(32), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("embedding", sa.dialects.postgresql.VECTOR(768), nullable=True),
        sa.Column("simulated", sa.Boolean, default=False, nullable=False),
        sa.Column("planted_segment", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_unique_constraint("uq_seller_signal_ext", "shopper_signals", ["seller_id", "external_id"])
    op.create_index("ix_shopper_signals_seller_id", "shopper_signals", ["seller_id"])
    op.create_index("ix_shopper_signals_source", "shopper_signals", ["source"])
    op.create_index("ix_shopper_signals_category", "shopper_signals", ["category"])
    op.create_index("ix_shopper_signals_price_bucket", "shopper_signals", ["price_bucket"])
    op.create_index("ix_shopper_signals_seller_source_category", "shopper_signals", ["seller_id", "source", "category"])
    op.create_index("ix_shopper_signals_simulated_planted", "shopper_signals", ["simulated", "planted_segment"])

    # personas
    op.create_table(
        "personas",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("cluster_id", sa.Integer, nullable=False),
        sa.Column("persona_name", sa.String(128), nullable=False),
        sa.Column("tagline", sa.Text, nullable=True),
        sa.Column("signal_count", sa.Integer, default=0, nullable=False),
        sa.Column("share_pct", sa.Float, default=0.0, nullable=False),
        sa.Column("top_keywords", sa.JSON, default=list, nullable=False),
        sa.Column("pain_points", sa.JSON, default=list, nullable=False),
        sa.Column("buying_triggers", sa.JSON, default=list, nullable=False),
        sa.Column("dominant_price_bucket", sa.String(32), nullable=True),
        sa.Column("centroid_2d", sa.JSON, default=list, nullable=False),
        sa.Column("sample_signals", sa.JSON, default=list, nullable=False),
        sa.Column("ad_kit", sa.JSON, default=dict, nullable=False),
        sa.Column("embedding", sa.dialects.postgresql.VECTOR(768), nullable=True),
        sa.Column("discovery_run_id", UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_index("ix_personas_seller_id", "personas", ["seller_id"])
    op.create_index("ix_personas_discovery_run_id", "personas", ["discovery_run_id"])
    op.create_unique_constraint("uq_seller_persona_run", "personas", ["seller_id", "cluster_id", "discovery_run_id"])

    # discovery_runs
    op.create_table(
        "discovery_runs",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(64), nullable=True),
        sa.Column("sub_niche", sa.String(64), nullable=True),
        sa.Column("custom_prompt", sa.Text, nullable=True),
        sa.Column("cluster_dim", sa.Integer, default=8, nullable=False),
        sa.Column("k_min", sa.Integer, default=3, nullable=False),
        sa.Column("k_max", sa.Integer, default=8, nullable=False),
        sa.Column("use_gemini", sa.Boolean, default=True, nullable=False),
        sa.Column("total_signals", sa.Integer, default=0, nullable=False),
        sa.Column("best_k", sa.Integer, default=0, nullable=False),
        sa.Column("best_silhouette_score", sa.Float, default=0.0, nullable=False),
        sa.Column("gmm_bic", sa.Float, default=0.0, nullable=False),
        sa.Column("k_diagnostics", sa.JSON, default=list, nullable=False),
        sa.Column("embedding_backend", sa.String(64), nullable=True),
        sa.Column("naming_backend", sa.String(64), nullable=True),
        sa.Column("status", sa.Enum("pending", "running", "completed", "failed", name="discovery_status"), default="pending", nullable=False),
        sa.Column("error_message", sa.Text, nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_discovery_runs_seller_id", "discovery_runs", ["seller_id"])

    # campaigns
    op.create_table(
        "campaigns",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("persona_id", UUID(as_uuid=True), sa.ForeignKey("personas.id", ondelete="SET NULL"), nullable=True),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("headline", sa.Text, nullable=True),
        sa.Column("utm_source", sa.String(64), default="meta", nullable=False),
        sa.Column("utm_medium", sa.String(64), default="social", nullable=False),
        sa.Column("utm_campaign", sa.String(128), nullable=False),
        sa.Column("utm_content", sa.String(128), nullable=True),
        sa.Column("utm_term", sa.String(128), nullable=True),
        sa.Column("status", sa.Enum("draft", "launched", "paused", "completed", name="campaign_status"), default="draft", nullable=False),
        sa.Column("budget_inr", sa.Integer, nullable=True),
        sa.Column("geo_targeting", sa.JSON, default=list, nullable=False),
        sa.Column("geo_exclusions", sa.JSON, default=list, nullable=False),
        sa.Column("launched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_index("ix_campaigns_seller_id", "campaigns", ["seller_id"])
    op.create_index("ix_campaigns_persona_id", "campaigns", ["persona_id"])

    # analytics_events
    op.create_table(
        "analytics_events",
        sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", UUID(as_uuid=True), sa.ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True),
        sa.Column("persona_id", UUID(as_uuid=True), sa.ForeignKey("personas.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.Enum("click", "view", "cart_add", "purchase", "demo_checkout", name="event_type"), nullable=False),
        sa.Column("product_sku", sa.String(64), nullable=True),
        sa.Column("utm_source", sa.String(64), nullable=True),
        sa.Column("utm_medium", sa.String(64), nullable=True),
        sa.Column("utm_campaign", sa.String(128), nullable=True),
        sa.Column("utm_content", sa.String(128), nullable=True),
        sa.Column("utm_term", sa.String(128), nullable=True),
        sa.Column("revenue_inr", sa.Integer, nullable=True),
        sa.Column("session_id", sa.String(128), nullable=True),
        sa.Column("user_agent", sa.Text, nullable=True),
        sa.Column("ip_hash", sa.String(64), nullable=True),
        sa.Column("properties", sa.JSON, default=dict, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_analytics_events_seller_id", "analytics_events", ["seller_id"])
    op.create_index("ix_analytics_events_campaign_id", "analytics_events", ["campaign_id"])
    op.create_index("ix_analytics_events_persona_id", "analytics_events", ["persona_id"])
    op.create_index("ix_analytics_events_event_type", "analytics_events", ["event_type"])
    op.create_index("ix_analytics_events_product_sku", "analytics_events", ["product_sku"])
    op.create_index("ix_analytics_events_session_id", "analytics_events", ["session_id"])
    op.create_index("ix_analytics_events_seller_event_created", "analytics_events", ["seller_id", "event_type", "created_at"])
    op.create_index("ix_analytics_events_campaign_created", "analytics_events", ["campaign_id", "created_at"])
    op.create_index("ix_analytics_events_session_created", "analytics_events", ["session_id", "created_at"])

    # embeddings
    op.create_table(
        "embeddings",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("entity_type", sa.Enum("product", "signal", "persona", "review", name="embedding_entity"), nullable=False),
        sa.Column("entity_id", UUID(as_uuid=True), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("vector", sa.dialects.postgresql.VECTOR(768), nullable=False),
        sa.Column("model", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_unique_constraint("uq_embedding_entity", "embeddings", ["entity_type", "entity_id"])
    op.create_index("ix_embeddings_seller_id", "embeddings", ["seller_id"])
    op.create_index("ix_embeddings_entity_type", "embeddings", ["entity_type"])
    op.create_index("ix_embeddings_seller_type", "embeddings", ["seller_id", "entity_type"])

    # rate_limits
    op.create_table(
        "rate_limits",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("seller_id", UUID(as_uuid=True), sa.ForeignKey("sellers.id", ondelete="CASCADE"), nullable=True),
        sa.Column("key", sa.String(128), nullable=False),
        sa.Column("count", sa.Integer, default=0, nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("window_seconds", sa.Integer, default=60, nullable=False),
        sa.Column("max_requests", sa.Integer, default=45, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
    )
    op.create_unique_constraint("uq_seller_rate_limit", "rate_limits", ["seller_id", "key"])
    op.create_index("ix_rate_limits_seller_id", "rate_limits", ["seller_id"])
    op.create_index("ix_rate_limits_key", "rate_limits", ["key"])


def downgrade() -> None:
    # Drop tables in reverse order
    op.drop_table("rate_limits")
    op.drop_table("embeddings")
    op.drop_table("analytics_events")
    op.drop_table("campaigns")
    op.drop_table("discovery_runs")
    op.drop_table("personas")
    op.drop_table("shopper_signals")
    op.drop_table("products")
    op.drop_table("sellers")

    # Drop enums
    op.execute("DROP TYPE IF EXISTS signal_source")
    op.execute("DROP TYPE IF EXISTS discovery_status")
    op.execute("DROP TYPE IF EXISTS campaign_status")
    op.execute("DROP TYPE IF EXISTS event_type")
    op.execute("DROP TYPE IF EXISTS embedding_entity")