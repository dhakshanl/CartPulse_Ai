# Data Sources & Generation Log

Generated: 2026-11-29T11:48:15.915495
Random seed: 42

## Public Datasets Used

## Planted Segments (for clustering validation)

### budget_gift_buyers
- **Description**: College students and young professionals buying affordable gifts under ₹800
- **Keywords**: gift, budget, under 800, college, student, birthday, diwali, hamper
- **Price Range (INR)**: 300–800
- **Categories**: Skincare, Jewelry & Gifting
- **Signal Count**: 93

### sensitive_skin_buyers
- **Description**: Buyers with sensitive/eczema-prone skin seeking fragrance-free, barrier-repair products
- **Keywords**: fragrance free, sensitive, eczema, ceramide, barrier, rosacea, gentle, no sting
- **Price Range (INR)**: 400–1200
- **Categories**: Skincare
- **Signal Count**: 19

### anti_aging_seekers
- **Description**: Mid-30s+ buyers investing in vitamin C, peptides, retinoids for aging concerns
- **Keywords**: anti aging, vitamin c, retinol, peptide, wrinkle, firming, dark spots, radiance
- **Price Range (INR)**: 800–2500
- **Categories**: Skincare
- **Signal Count**: 20

### acne_prone_teens
- **Description**: Teen/early-20s buyers with active acne seeking salicylic acid, niacinamide, oil control
- **Keywords**: acne, breakout, salicylic, niacinamide, oily, pimple, blackhead, hostel
- **Price Range (INR)**: 300–900
- **Categories**: Skincare
- **Signal Count**: 21

## Simulated Data

- All simulated records have `"simulated": true`
- Sources: `search_query`, `cart_exit` (plus `instagram_dm`, `whatsapp_inquiry` for reviews)
- Demand-gap searches: 50 queries for products NOT in catalog
- Price buckets in INR: `under_600`, `600_to_1200`, `1200_plus`
- Regions: 8 Indian metro/regional clusters

## Files Written

- `catalog_sephora.json` — Merged catalog (original + new)
- `signals_sephora.json` — Merged signals (original + new + simulated)
- `planted_segments.json` — Planted segment definitions for validation
- `data/raw/` — Raw downloads (gitignored)

---
*This file is auto-generated. Do not edit manually.*