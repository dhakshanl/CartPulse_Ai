"""Generate the 6-slide Code to Cart Hackathon Pitch Deck PDF for Team Knights."""

import os
from reportlab.lib.colors import HexColor, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

# Slide dimensions: 16:9 widescreen (13.333 x 7.5 in = 960 x 540 pt)
W, H = 960, 540

FONTS_DIR = r"C:\Windows\Fonts"
pdfmetrics.registerFont(TTFont("Sans", os.path.join(FONTS_DIR, "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("SansBold", os.path.join(FONTS_DIR, "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("SansSemi", os.path.join(FONTS_DIR, "seguisb.ttf")))
pdfmetrics.registerFont(TTFont("Mono", os.path.join(FONTS_DIR, "consola.ttf")))

NAVY = HexColor("#0B1120")
NAVY_CARD = HexColor("#131D33")
NAVY_BORDER = HexColor("#243452")
BG_LIGHT = HexColor("#F8FAFC")
CARD_BG = HexColor("#FFFFFF")
BORDER = HexColor("#E2E8F0")

INDIGO = HexColor("#4F46E5")
INDIGO_LIGHT = HexColor("#EEF2FF")
INDIGO_GLOW = HexColor("#818CF8")
CYAN = HexColor("#0891B2")
CYAN_BRIGHT = HexColor("#06B6D4")
CYAN_LIGHT = HexColor("#ECFEFF")
EMERALD = HexColor("#059669")
EMERALD_LIGHT = HexColor("#ECFDF5")
ROSE = HexColor("#E11D48")
ROSE_LIGHT = HexColor("#FFF1F2")
AMBER = HexColor("#D97706")
AMBER_LIGHT = HexColor("#FFFBEB")

TEXT_DARK = HexColor("#0F172A")
TEXT_BODY = HexColor("#334155")
TEXT_MUTED = HexColor("#64748B")
TEXT_SLATE = HexColor("#94A3B8")


def draw_paragraph(c, html_text, x, y_top, width, style):
    p = Paragraph(html_text, style)
    _, h = p.wrapOn(c, width, 1000)
    p.drawOn(c, x, y_top - h)
    return h


def style(name, font="Sans", size=10.5, leading=14.5, color=TEXT_BODY, align=0):
    return ParagraphStyle(
        name=name,
        fontName=font,
        fontSize=size,
        leading=leading,
        textColor=color,
        alignment=align,
    )


def draw_round_card(c, x, y_bottom, w, h, radius=10, fill=CARD_BG, stroke=BORDER, stroke_w=1):
    c.saveState()
    c.setFillColor(fill)
    if stroke and stroke_w > 0:
        c.setStrokeColor(stroke)
        c.setLineWidth(stroke_w)
        c.roundRect(x, y_bottom, w, h, radius, stroke=1, fill=1)
    else:
        c.roundRect(x, y_bottom, w, h, radius, stroke=0, fill=1)
    c.restoreState()


def draw_pill(c, x, y_bottom, text, bg=INDIGO_LIGHT, fg=INDIGO, font="SansBold", size=8.5, pad_x=10, h=20):
    c.saveState()
    tw = pdfmetrics.stringWidth(text, font, size)
    w = tw + pad_x * 2
    c.setFillColor(bg)
    c.roundRect(x, y_bottom, w, h, h / 2, stroke=0, fill=1)
    c.setFillColor(fg)
    c.setFont(font, size)
    c.drawString(x + pad_x, y_bottom + (h - size) / 2 + 1.5, text)
    c.restoreState()
    return w


def draw_chrome(c, slide_num, total_slides, section_tag, title, subtitle):
    c.setFillColor(BG_LIGHT)
    c.rect(0, 0, W, H, stroke=0, fill=1)

    c.setFillColor(INDIGO)
    c.rect(0, H - 4, W * 0.65, 4, stroke=0, fill=1)
    c.setFillColor(CYAN_BRIGHT)
    c.rect(W * 0.65, H - 4, W * 0.35, 4, stroke=0, fill=1)

    draw_pill(c, 42, H - 46, section_tag, bg=INDIGO_LIGHT, fg=INDIGO, size=8.5, h=19)

    c.setFont("SansSemi", 9.5)
    c.setFillColor(TEXT_MUTED)
    c.drawRightString(W - 42, H - 40, "CartPulse AI   |   Team Knights")

    c.setFont("SansBold", 22)
    c.setFillColor(TEXT_DARK)
    c.drawString(42, H - 76, title)

    c.setFont("Sans", 11)
    c.setFillColor(TEXT_MUTED)
    c.drawString(42, H - 94, subtitle)

    c.setStrokeColor(BORDER)
    c.setLineWidth(1)
    c.line(42, H - 104, W - 42, H - 104)

    c.setStrokeColor(BORDER)
    c.line(42, 34, W - 42, 34)
    c.setFont("Sans", 8.5)
    c.setFillColor(TEXT_MUTED)
    c.drawString(42, 18, "Code to Cart: AI x E-Commerce Hackathon  •  KartAI x CodeXcelerate")
    c.setFont("SansSemi", 8.5)
    c.setFillColor(TEXT_DARK)
    c.drawRightString(W - 42, 18, f"Slide {slide_num} of {total_slides}")


def draw_arrow(c, x1, y, x2, color=INDIGO):
    c.saveState()
    c.setStrokeColor(color)
    c.setFillColor(color)
    c.setLineWidth(1.8)
    c.line(x1, y, x2 - 5, y)
    p = c.beginPath()
    p.moveTo(x2, y)
    p.lineTo(x2 - 7, y + 4)
    p.lineTo(x2 - 7, y - 4)
    p.close()
    c.drawPath(p, stroke=0, fill=1)
    c.restoreState()


def build_slide_1(c):
    c.setFillColor(NAVY)
    c.rect(0, 0, W, H, stroke=0, fill=1)

    c.saveState()
    c.setFillColor(HexColor("#172554"))
    c.circle(W - 90, H - 70, 190, stroke=0, fill=1)
    c.setFillColor(HexColor("#0E293B"))
    c.circle(W - 200, 120, 130, stroke=0, fill=1)
    c.setFillColor(HexColor("#1E1B4B"))
    c.circle(90, 40, 110, stroke=0, fill=1)
    c.restoreState()

    c.setFillColor(INDIGO)
    c.rect(0, H - 5, W * 0.6, 5, stroke=0, fill=1)
    c.setFillColor(CYAN_BRIGHT)
    c.rect(W * 0.6, H - 5, W * 0.4, 5, stroke=0, fill=1)

    draw_pill(
        c,
        52,
        H - 76,
        "CODE TO CART: AI x E-COMMERCE HACKATHON   |   KARTAI x CODEXCELERATE",
        bg=HexColor("#1E293B"),
        fg=CYAN_BRIGHT,
        font="SansBold",
        size=8.5,
        pad_x=14,
        h=24,
    )

    c.setFont("SansBold", 44)
    c.setFillColor(white)
    c.drawString(52, H - 150, "CartPulse AI")

    st_hero = style("hero", font="SansSemi", size=16, leading=22, color=HexColor("#CBD5E1"))
    draw_paragraph(
        c,
        "Find the Right Customers &amp; Top Sales Areas for Any E-Commerce Domain",
        52,
        H - 166,
        520,
        st_hero,
    )

    st_sub = style("herosub", font="Sans", size=11.5, leading=16.5, color=TEXT_SLATE)
    draw_paragraph(
        c,
        "Built for the KartAI D2C ecosystem: sellers pick a specific domain (Healthcare, Education, "
        "Skincare, Ethnic Wear, Jewelry) and CartPulse discovers buyer personas, top-converting regions, "
        "IG/WhatsApp ad kits, and a voice-ready Ad-to-Cart Copilot.",
        52,
        H - 222,
        510,
        st_sub,
    )

    draw_round_card(c, 595, 184, 313, 272, radius=14, fill=NAVY_CARD, stroke=NAVY_BORDER, stroke_w=1.2)
    c.setFont("SansBold", 10)
    c.setFillColor(CYAN_BRIGHT)
    c.drawString(616, 430, "DOMAIN-TO-CART AI FLYWHEEL")

    loop_items = [
        ("1. Pick Domain & Niche", "Healthcare, Education, Skincare, Ethnic or Custom", INDIGO_GLOW),
        ("2. UMAP + K-Means + GMM", "Auto-K silhouette & soft visitor probabilities", CYAN_BRIGHT),
        ("3. Top Sales Areas & Kits", "Best regions, budget split, IG Reels & WhatsApp DMs", AMBER),
        ("4. Ad-to-Cart Copilot", "Grounded SKU bundles & demo attribution checkout", EMERALD),
    ]
    ly = 370
    for title_t, desc_t, dot_c in loop_items:
        draw_round_card(c, 616, ly, 271, 44, radius=8, fill=HexColor("#0F172A"), stroke=NAVY_BORDER, stroke_w=0.8)
        c.setFillColor(dot_c)
        c.circle(632, ly + 22, 5, stroke=0, fill=1)
        c.setFont("SansBold", 10)
        c.setFillColor(white)
        c.drawString(646, ly + 26, title_t)
        c.setFont("Sans", 8.5)
        c.setFillColor(TEXT_SLATE)
        c.drawString(646, ly + 11, desc_t)
        ly -= 55

    draw_round_card(c, 52, 42, 856, 118, radius=12, fill=NAVY_CARD, stroke=NAVY_BORDER, stroke_w=1.2)
    draw_pill(c, 72, 126, "TEAM KNIGHTS", bg=INDIGO, fg=white, font="SansBold", size=9, pad_x=12, h=22)
    c.setFont("Sans", 9.5)
    c.setFillColor(TEXT_SLATE)
    c.drawString(182, 132, "Code to Cart Buildathon  •  November 2026  •  KartAI Ecosystem")

    draw_round_card(c, 72, 56, 396, 58, radius=8, fill=HexColor("#0F172A"), stroke=NAVY_BORDER, stroke_w=0.8)
    c.setFillColor(INDIGO)
    c.circle(100, 85, 16, stroke=0, fill=1)
    c.setFont("SansBold", 11)
    c.setFillColor(white)
    c.drawCentredString(100, 81, "SP")
    c.setFont("SansBold", 12)
    c.drawString(126, 91, "Surya Prakash B")
    c.setFont("SansSemi", 9)
    c.setFillColor(CYAN_BRIGHT)
    c.drawString(126, 75, "AI & Backend Architect")
    c.setFont("Sans", 8)
    c.setFillColor(TEXT_SLATE)
    c.drawString(126, 62, "Embeddings, UMAP+KMeans+GMM, Geo Engine & FastAPI")

    draw_round_card(c, 488, 56, 400, 58, radius=8, fill=HexColor("#0F172A"), stroke=NAVY_BORDER, stroke_w=0.8)
    c.setFillColor(CYAN)
    c.circle(516, 85, 16, stroke=0, fill=1)
    c.setFont("SansBold", 11)
    c.setFillColor(white)
    c.drawCentredString(516, 81, "DK")
    c.setFont("SansBold", 12)
    c.drawString(542, 91, "Dhakshan")
    c.setFont("SansSemi", 9)
    c.setFillColor(CYAN_BRIGHT)
    c.drawString(542, 75, "Full-Stack, Frontend UX & Analytics Engineer")
    c.setFont("Sans", 8)
    c.setFillColor(TEXT_SLATE)
    c.drawString(542, 62, "Next.js Persona Explorer, Sales Areas & Copilot Store")

    c.showPage()


def build_slide_2(c):
    draw_chrome(
        c,
        2,
        6,
        "01 / THE PRIMARY PROBLEM",
        "The Blind Ad Spend, Wrong-City & Wrong-Customer Trap",
        "Independent D2C sellers guess who buys and advertise pan-India blindly — wasting budget on mismatched clicks & regions.",
    )

    stats = [
        ("60–75%", "Ad Spend Lost on Wrong Clicks & Areas",
         "Sellers boost posts pan-India when 70%+ of domain demand clusters in specific climate, student, or metro hubs.",
         ROSE, ROSE_LIGHT),
        ("1-Size", "Generic Creatives Ignore Micro-Needs",
         "A brand runs one '20% Off' ad when buyers actually split into distinct sub-niches with different pain points.",
         AMBER, AMBER_LIGHT),
        ("~70%", "Broken IG/Ad-to-Storefront Handoff",
         "Instagram/WhatsApp buyers who click an ad land on a static homepage with zero tailored bundle guidance.",
         INDIGO, INDIGO_LIGHT),
    ]
    sx = 42
    cw = 280
    for big, label, desc, acc, tint in stats:
        draw_round_card(c, sx, 318, cw, 106, radius=10, fill=CARD_BG, stroke=BORDER)
        c.setFillColor(acc)
        c.rect(sx, 420, cw, 4, stroke=0, fill=1)
        draw_pill(c, sx + 14, 386, big, bg=tint, fg=acc, font="SansBold", size=12.5, pad_x=10, h=24)
        c.setFont("SansBold", 10.6)
        c.setFillColor(TEXT_DARK)
        c.drawString(sx + 14, 366, label)
        st = style("s2stat", size=8.8, leading=12.2, color=TEXT_BODY)
        draw_paragraph(c, desc, sx + 14, 360, cw - 28, st)
        sx += cw + 18

    c.setFont("SansBold", 12)
    c.setFillColor(TEXT_DARK)
    c.drawString(42, 294, "Who Faces This Problem Across Indian D2C Commerce")

    stakeholders = [
        (
            "SELLERS & MARKETERS",
            "No Clarity on WHO or WHERE",
            [
                "<b>Blind targeting:</b> Sellers don't know which sub-personas exist or which cities (e.g., Mumbai vs. Kota) convert best.",
                "<b>Data trapped in DMs:</b> Real buyer objections sit unread inside Instagram DMs, WhatsApp chats, and reviews.",
            ],
            INDIGO,
            INDIGO_LIGHT,
        ),
        (
            "ONLINE STORES (KARTAI D2C)",
            "High CAC & Discount Margin Loss",
            [
                "<b>Pan-India ad waste:</b> Advertising winter barrier creams in humid coasts or UPSC kits outside exam belts burns ROAS.",
                "<b>No data science team:</b> Small founders need domain-level answers without hiring analysts.",
            ],
            ROSE,
            ROSE_LIGHT,
        ),
        (
            "SHOPPERS",
            "Irrelevant Ads & Post-Click Bounce",
            [
                "<b>Ad mismatch:</b> Generic promotions ignore real constraints (acne-safe, anti-tarnish, budget, delivery speed).",
                "<b>Cluttered storefronts:</b> Clicking an ad drops shoppers onto raw filter grids instead of an instant bundle.",
            ],
            CYAN,
            CYAN_LIGHT,
        ),
    ]

    kx = 42
    for tag, head, bullets, acc, tint in stakeholders:
        draw_round_card(c, kx, 128, cw, 154, radius=10, fill=CARD_BG, stroke=BORDER)
        draw_pill(c, kx + 14, 250, tag, bg=tint, fg=acc, font="SansBold", size=8, pad_x=9, h=18)
        c.setFont("SansBold", 11)
        c.setFillColor(TEXT_DARK)
        c.drawString(kx + 14, 232, head)
        by = 218
        st_b = style("s2b", size=8.8, leading=12.5, color=TEXT_BODY)
        for b in bullets:
            h_used = draw_paragraph(c, "• " + b, kx + 14, by, cw - 26, st_b)
            by -= h_used + 6
        kx += cw + 18

    draw_round_card(c, 42, 48, 876, 66, radius=10, fill=HexColor("#FFF1F2"), stroke=HexColor("#FECDD3"))
    c.setFont("SansBold", 9.5)
    c.setFillColor(ROSE)
    c.drawString(58, 95, "THE BROKEN ACQUISITION LOOP TODAY")

    steps_broken = [
        ("Pan-India Broad Ads", "Ignores region & sub-niche"),
        ("Wrong Clicks Arrive", "High CPC, low intent fit"),
        ("Static Storefront", "No match to ad promise"),
        ("High CAC & Cart Exit", "Zero clues for next campaign"),
    ]
    fx = 58
    for idx, (t1, t2) in enumerate(steps_broken):
        draw_round_card(c, fx, 56, 186, 33, radius=6, fill=white, stroke=HexColor("#FDA4AF"))
        c.setFont("SansBold", 9)
        c.setFillColor(TEXT_DARK)
        c.drawString(fx + 10, 76, t1)
        c.setFont("Sans", 7.8)
        c.setFillColor(TEXT_MUTED)
        c.drawString(fx + 10, 63, t2)
        if idx < 3:
            draw_arrow(c, fx + 189, 72, fx + 211, color=ROSE)
        fx += 214

    c.showPage()


def build_slide_3(c):
    draw_chrome(
        c,
        3,
        6,
        "02 / THE AI SOLUTION",
        "CartPulse AI: Domain-First Customer & Sales Area Engine",
        "Select any product domain — discover exact buyer personas, top-converting cities, and channel-ready ad kits.",
    )

    draw_round_card(c, 42, 360, 876, 66, radius=10, fill=NAVY, stroke=INDIGO, stroke_w=1.5)
    draw_pill(c, 58, 398, "IN ONE LINE", bg=INDIGO, fg=white, font="SansBold", size=8, pad_x=10, h=18)
    st_one = style("s3one", font="SansSemi", size=11.8, leading=16.5, color=white)
    draw_paragraph(
        c,
        "An AI growth &amp; conversion brain for D2C stores: pick a domain or custom niche to uncover "
        "UMAP+GMM buyer personas, top sales regions with budget splits, IG/WhatsApp ad kits, and an Ad-to-Cart Copilot.",
        142,
        416,
        758,
        st_one,
    )

    pillars = [
        (
            "PILLAR 1",
            "Domain & Soft Persona Discovery",
            "Sellers pick <b>Healthcare, Education, Skincare, Ethnic Wear, Jewelry</b> or any custom niche. "
            "UMAP + K-Means (Silhouette) + <b>GMM</b> reveal soft visitor memberships (e.g. <i>70% A, 30% B</i>).",
            INDIGO,
            INDIGO_LIGHT,
        ),
        (
            "PILLAR 2",
            "Top Sales Areas & Channel Kits",
            "Scores Indian regions (0–100) to allocate 100% ad budget across top cities, flags geo exclusions, "
            "and generates <b>Instagram Reel hooks</b>, <b>WhatsApp recovery DMs</b> &amp; negative keywords.",
            AMBER,
            AMBER_LIGHT,
        ),
        (
            "PILLAR 3",
            "Voice-Ready Ad-to-Cart Copilot",
            "Ad clicks land on a storefront Copilot (text + Web Speech voice input) that builds grounded "
            "in-stock bundles and logs simulated Demo Checkout attribution back to persona &amp; area.",
            EMERALD,
            EMERALD_LIGHT,
        ),
    ]

    px = 42
    pw = 280
    for tag, title, desc, acc, tint in pillars:
        draw_round_card(c, px, 210, pw, 136, radius=10, fill=CARD_BG, stroke=BORDER)
        draw_pill(c, px + 14, 318, tag, bg=tint, fg=acc, font="SansBold", size=8, pad_x=8, h=17)
        c.setFont("SansBold", 11.2)
        c.setFillColor(TEXT_DARK)
        c.drawString(px + 14, 298, title)
        st_p = style("s3p", size=9, leading=13, color=TEXT_BODY)
        draw_paragraph(c, desc, px + 14, 288, pw - 28, st_p)
        px += pw + 18

    draw_round_card(c, 42, 48, 876, 148, radius=10, fill=CARD_BG, stroke=BORDER)
    c.setFont("SansBold", 11)
    c.setFillColor(TEXT_DARK)
    c.drawString(58, 176, "What Makes CartPulse AI Different?")

    c.setFillColor(HexColor("#F1F5F9"))
    c.rect(58, 148, 844, 20, stroke=0, fill=1)
    c.setFont("SansBold", 8.5)
    c.setFillColor(TEXT_MUTED)
    c.drawString(68, 155, "CAPABILITY")
    c.drawString(230, 155, "TYPICAL AD TOOLS / FAQ CHATBOTS")
    c.setFillColor(INDIGO)
    c.drawString(560, 155, "CARTPULSE AI (OUR PROTOTYPE)")

    rows = [
        ("Persona Discovery", "Manual guesswork or single-label LLM tags", "UMAP 8D+2D -> K-Means (K=3..8 Silhouette) -> GMM soft % + Gemini"),
        ("Where to Sell (Geo)", "Blanket pan-India spend with zero city ranking", "0-100 Area Opportunity Score, 100% budget split & geo exclusions"),
        ("Indian D2C Channels", "Generic ad headlines only", "Meta/Google keywords + IG Reel Hooks + WhatsApp Recovery DMs"),
        ("Post-Click Checkout", "Static product grid or hallucinated chat answers", "In-stock RAG bundle Copilot + Voice input + Attribution Receipt"),
    ]
    ry = 128
    for cap, trad, ours in rows:
        c.setStrokeColor(BORDER)
        c.setLineWidth(0.6)
        c.line(58, ry - 5, 902, ry - 5)
        c.setFont("SansBold", 8.8)
        c.setFillColor(TEXT_DARK)
        c.drawString(68, ry, cap)
        c.setFont("Sans", 8.6)
        c.setFillColor(TEXT_MUTED)
        c.drawString(230, ry, trad)
        c.setFont("SansSemi", 8.6)
        c.setFillColor(INDIGO)
        c.drawString(560, ry, ours)
        ry -= 21

    c.showPage()


def build_slide_4(c):
    draw_chrome(
        c,
        4,
        6,
        "03 / HOW IT WORKS",
        "End-to-End ML Architecture & Implemented Tech Stack",
        "Live pipeline combining Gemini embeddings, UMAP, Silhouette K-Means, GMM soft clustering, and Geo scoring.",
    )

    c.setFont("SansBold", 11)
    c.setFillColor(TEXT_DARK)
    c.drawString(42, 412, "Live Data & AI Flow")

    flow_steps = [
        ("1. Domain & Signals", "Pick vertical/sub-niche or custom niche + regional DMs/reviews", INDIGO, INDIGO_LIGHT),
        ("2. UMAP + Silhouette", "Embed -> UMAP (8D & 2D) -> best K in 3..8 via silhouette_score", CYAN, CYAN_LIGHT),
        ("3. GMM + Batch Gemini", "GMM soft % + 1-call Gemini naming, IG Reels & WhatsApp DMs", AMBER, AMBER_LIGHT),
        ("4. Areas & Copilot", "Top Sales Areas budget split + grounded bundle & Demo Checkout", EMERALD, EMERALD_LIGHT),
    ]
    fx = 42
    fw = 200
    for idx, (ft, fd, acc, tint) in enumerate(flow_steps):
        draw_round_card(c, fx, 314, fw, 88, radius=9, fill=CARD_BG, stroke=acc, stroke_w=1.2)
        draw_pill(c, fx + 12, 375, ft, bg=tint, fg=acc, font="SansBold", size=8.5, pad_x=9, h=18)
        st_f = style("s4f", size=8.6, leading=12.0, color=TEXT_BODY)
        draw_paragraph(c, fd, fx + 12, 366, fw - 24, st_f)
        if idx < 3:
            draw_arrow(c, fx + fw + 3, 358, fx + fw + 22, color=TEXT_MUTED)
        fx += fw + 25

    draw_round_card(c, 42, 48, 428, 250, radius=10, fill=CARD_BG, stroke=BORDER)
    draw_pill(c, 58, 268, "CORE ML & AI PIPELINE", bg=INDIGO_LIGHT, fg=INDIGO, font="SansBold", size=8.5, pad_x=10, h=19)

    ai_items = [
        ("1. Embeddings + Free-Tier Cache + Offline Fallback",
         "Uses gemini-embedding-001 (768D) with process caching and deterministic TF-IDF+SVD fallback so bulk presets never fail on rate limits."),
        ("2. UMAP (8D Cluster + 2D Map) & Silhouette K-Means",
         "Compresses embeddings to 8D before running K-Means across K=3..8, picking optimal K via silhouette_score while guarding against singleton clusters."),
        ("3. GMM Soft Membership + Single-Batch Gemini Naming",
         "Fits GaussianMixture on K-Means centroids for soft visitor %, then names all clusters in 1 structured gemini-3.5-flash-lite call."),
        ("4. Sales Area Engine & Demand-Gap Radar",
         "Ranks Indian regions by signal density, domain fit & urgency while flagging out-of-stock / low-coverage shopper queries."),
    ]
    ay = 256
    st_ai = style("s4ai", size=8.3, leading=11.6, color=TEXT_BODY)
    for head_a, body_a in ai_items:
        c.setFont("SansBold", 9.3)
        c.setFillColor(TEXT_DARK)
        c.drawString(58, ay, head_a)
        h_u = draw_paragraph(c, body_a, 58, ay - 12, 396, st_ai)
        ay -= h_u + 19

    draw_round_card(c, 488, 48, 430, 250, radius=10, fill=NAVY, stroke=NAVY_BORDER)
    draw_pill(c, 504, 268, "DEPLOYED TECH STACK", bg=HexColor("#1E293B"), fg=CYAN_BRIGHT, font="SansBold", size=8.5, pad_x=10, h=19)

    stack_rows = [
        ("Frontend UI", "Next.js 15, React 19, Tailwind v4", "Domain Selector, 2D UMAP Map, Geo Panel, Copilot & Voice", INDIGO_GLOW),
        ("Backend API", "Python FastAPI + Pydantic v2", "9 REST endpoints + precomputed startup cache (<50ms)", CYAN_BRIGHT),
        ("AI Models", "gemini-embedding-001 + 3.5-flash-lite", "Structured JSON Ad/IG/WA synthesis & custom niche builder", EMERALD),
        ("ML & Clustering", "UMAP-learn + scikit-learn", "Cosine UMAP, Silhouette K-Means & GaussianMixture", AMBER),
        ("Hosting & Data", "Vercel Serverless | 30 D2C + 120 Amazon", "Precomputed multi-domain snapshots + real Amazon check", HexColor("#F472B6")),
    ]
    sy = 224
    for layer, tech, role, dot in stack_rows:
        draw_round_card(c, 504, sy, 398, 34, radius=7, fill=NAVY_CARD, stroke=NAVY_BORDER, stroke_w=0.8)
        c.setFillColor(dot)
        c.circle(518, sy + 17, 4.5, stroke=0, fill=1)
        c.setFont("SansBold", 9.2)
        c.setFillColor(white)
        c.drawString(530, sy + 19, f"{layer}:")
        c.setFont("Mono", 8.0)
        c.setFillColor(CYAN_BRIGHT)
        c.drawString(624, sy + 19, tech)
        c.setFont("Sans", 8)
        c.setFillColor(TEXT_SLATE)
        c.drawString(530, sy + 6, role)
        sy -= 40

    c.showPage()


def build_slide_5(c):
    draw_chrome(
        c,
        5,
        6,
        "04 / IMPACT & GROWTH",
        "E-Commerce Value, Generalization & KartAI Ecosystem Fit",
        "Eliminating blind ad spend across regions and channels while boosting post-click bundle conversion.",
    )

    impacts = [
        (
            "FOR SELLERS & MARKETERS",
            "Who + Where",
            "Target Personas & Top Cities",
            "Replaces weeks of ad guesswork with data-backed buyer personas, 100% regional budget splits, negative exclusions, and ready IG/WhatsApp copy.",
            INDIGO,
            INDIGO_LIGHT,
        ),
        (
            "FOR ONLINE STORES",
            "Lower CAC",
            "Higher ROAS & Smart Bundles",
            "Cuts wasted pan-India clicks via geo-exclusions while the Ad-to-Cart Copilot lifts bundle AOV (+12–20% projected pilot target) without flat discounts.",
            EMERALD,
            EMERALD_LIGHT,
        ),
        (
            "GENERALIZATION CHECK",
            "120 Reviews",
            "Real Amazon Public Data",
            "Tested end-to-end on 120 real public customer reviews across 80 Amazon SKUs — proving our UMAP+GMM+Gemini pipeline generalizes beyond curated data.",
            CYAN,
            CYAN_LIGHT,
        ),
    ]

    ix = 42
    iw = 280
    for who, metric, mlabel, desc, acc, tint in impacts:
        draw_round_card(c, ix, 240, iw, 184, radius=10, fill=CARD_BG, stroke=BORDER)
        draw_pill(c, ix + 14, 394, who, bg=tint, fg=acc, font="SansBold", size=8, pad_x=9, h=18)
        c.setFont("SansBold", 24)
        c.setFillColor(acc)
        c.drawString(ix + 14, 356, metric)
        c.setFont("SansBold", 10.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(ix + 14, 338, mlabel)
        c.setStrokeColor(BORDER)
        c.line(ix + 14, 328, ix + iw - 14, 328)
        st_i = style("s5i", size=8.8, leading=12.8, color=TEXT_BODY)
        draw_paragraph(c, desc, ix + 14, 320, iw - 28, st_i)
        ix += iw + 18

    c.setFont("Sans", 8)
    c.setFillColor(TEXT_MUTED)
    c.drawString(42, 224, "* Note: Search logs, DM inquiries, regional baselines & Demo Checkout orders are simulated in the prototype; projected AOV/ROAS targets await live pilot validation.")

    draw_round_card(c, 42, 48, 876, 166, radius=10, fill=CARD_BG, stroke=BORDER)
    c.setFont("SansBold", 11.5)
    c.setFillColor(TEXT_DARK)
    c.drawString(58, 192, "How CartPulse AI Grows Inside the KartAI Ecosystem")

    phases = [
        ("PHASE 1  •  HACKATHON MVP (LIVE)", "Domain & Geo Intelligence",
         "• 5 D2C domains + Custom Niche + CSV upload\n• 2D UMAP + Silhouette + GMM Soft %\n• IG Reel hooks, WhatsApp DMs & Demo Store", INDIGO, INDIGO_LIGHT),
        ("PHASE 2  •  KARTAI INTEGRATION", "Live Store & Pin-Code Sync",
         "• Plug into KartAI voice co-founder Tanu\n• Feed real order pin-codes & WhatsApp logs\n• 1-click Meta Ads & WhatsApp broadcast sync", CYAN, CYAN_LIGHT),
        ("PHASE 3  •  SAAS FLYWHEEL", "Tiered Seller Growth Suite",
         "• Starter (₹999/mo) & Growth (₹3,999/mo)\n• Automated creative fatigue & ROAS alerts\n• Cross-city Indian D2C demand benchmarks", EMERALD, EMERALD_LIGHT),
    ]

    px = 58
    pw = 266
    for idx, (ptag, ptitle, pbody, acc, tint) in enumerate(phases):
        draw_round_card(c, px, 62, pw, 118, radius=8, fill=BG_LIGHT, stroke=BORDER)
        draw_pill(c, px + 12, 154, ptag, bg=tint, fg=acc, font="SansBold", size=7.6, pad_x=8, h=17)
        c.setFont("SansBold", 10.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(px + 12, 134, ptitle)
        st_ph = style("s5ph", size=8.5, leading=12.8, color=TEXT_BODY)
        draw_paragraph(c, pbody.replace("\n", "<br/>"), px + 12, 124, pw - 24, st_ph)
        if idx < 2:
            draw_arrow(c, px + pw + 3, 120, px + pw + 21, color=INDIGO)
        px += pw + 24

    c.showPage()


def build_slide_6(c):
    draw_chrome(
        c,
        6,
        6,
        "05 / BUILDATHON EXECUTION & LIVE MVP",
        "2-Day Buildathon Execution & Verified Prototype Scope",
        "Shipped end-to-end by Team Knights (28–29 Nov 2026) — tested locally & ready for live demo.",
    )

    draw_round_card(c, 42, 132, 428, 292, radius=10, fill=CARD_BG, stroke=INDIGO, stroke_w=1.2)
    draw_pill(c, 58, 394, "DAY 1  •  SHIPPED", bg=INDIGO, fg=white, font="SansBold", size=8.5, pad_x=10, h=20)
    c.setFont("SansBold", 12)
    c.setFillColor(TEXT_DARK)
    c.drawString(164, 399, "ML Pipeline, Domains & Geo Engine")

    day1_blocks = [
        ("5-Domain + Amazon Datasets", "Surya + Dhakshan",
         "Built 30-SKU / 90-signal Indian D2C dataset (Skincare, Healthcare, Education, Ethnic, Jewelry) + 120 real Amazon reviews."),
        ("UMAP + Silhouette K-Means + GMM", "Surya (AI/Backend)",
         "Implemented 8D/2D UMAP, K=3..8 Silhouette selection, GMM soft visitor %, and single-batch Gemini naming + IG/WA kits."),
        ("Top Sales Areas & FastAPI Cache", "Surya + Dhakshan",
         "Built geo.py regional scoring (0–100 + budget split), custom niche synthesizer, and precomputed startup cache."),
    ]
    dy = 374
    st_d = style("s6d", size=8.6, leading=12.2, color=TEXT_BODY)
    for btitle, owner, bdesc in day1_blocks:
        draw_round_card(c, 58, dy - 66, 396, 74, radius=8, fill=BG_LIGHT, stroke=BORDER)
        c.setFont("SansBold", 9.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(70, dy - 8, btitle)
        ow = pdfmetrics.stringWidth(owner, "SansSemi", 7.3) + 14
        draw_pill(c, 442 - ow, dy - 13, owner, bg=INDIGO_LIGHT, fg=INDIGO, font="SansSemi", size=7.3, pad_x=7, h=15)
        draw_paragraph(c, bdesc, 70, dy - 22, 372, st_d)
        dy -= 82

    draw_round_card(c, 490, 132, 428, 292, radius=10, fill=CARD_BG, stroke=CYAN, stroke_w=1.2)
    draw_pill(c, 506, 394, "DAY 2  •  UI, DEPLOY & PITCH", bg=CYAN, fg=white, font="SansBold", size=8.5, pad_x=10, h=20)
    c.setFont("SansBold", 12)
    c.setFillColor(TEXT_DARK)
    c.drawString(648, 399, "Next.js Store, QA & Submission")

    day2_blocks = [
        ("4-Tab Next.js 15 Workspace", "Dhakshan (Frontend)",
         "Shipped Domain Selector, 2D UMAP Explorer, Top Sales Areas panel, IG/WhatsApp Copy Kits, and Voice-ready Copilot."),
        ("Demo Checkout, Tests & Vercel Deploy", "Surya + Dhakshan",
         "Added simulated Demo Checkout receipt, pytest verification, Next.js serverless API routes on Vercel, and E2E probes."),
        ("2-Minute Demo Video & Repo Polish", "Team Knights",
         "Documented architecture & simulation notes in README, finalized 2-min script, and submitted live link + repo + video."),
    ]
    dy = 374
    for btitle, owner, bdesc in day2_blocks:
        draw_round_card(c, 506, dy - 66, 396, 74, radius=8, fill=BG_LIGHT, stroke=BORDER)
        c.setFont("SansBold", 9.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(518, dy - 8, btitle)
        ow = pdfmetrics.stringWidth(owner, "SansSemi", 7.3) + 14
        draw_pill(c, 890 - ow, dy - 13, owner, bg=CYAN_LIGHT, fg=CYAN, font="SansSemi", size=7.3, pad_x=7, h=15)
        draw_paragraph(c, bdesc, 518, dy - 22, 372, st_d)
        dy -= 82

    draw_round_card(c, 42, 48, 876, 70, radius=10, fill=NAVY, stroke=NAVY_BORDER)
    c.setFont("SansBold", 10)
    c.setFillColor(CYAN_BRIGHT)
    c.drawString(58, 98, "LIVE VERIFIED MVP CAPABILITIES")

    deliverables = [
        ("Domain & Custom Niche", "5 verticals + any custom query"),
        ("UMAP + GMM Explorer", "2D map & soft visitor %"),
        ("Top Sales Areas (Geo)", "0-100 score & 100% budget split"),
        ("Copilot & Demo Receipt", "IG/WA kits, voice & attribution"),
    ]
    cx = 58
    for dtitle, dsub in deliverables:
        draw_round_card(c, cx, 56, 202, 34, radius=6, fill=NAVY_CARD, stroke=NAVY_BORDER, stroke_w=0.8)
        c.setFillColor(EMERALD)
        c.circle(cx + 13, 73, 5.5, stroke=0, fill=1)
        c.saveState()
        c.setStrokeColor(white)
        c.setLineWidth(1.4)
        c.setLineCap(1)
        c.setLineJoin(1)
        p = c.beginPath()
        p.moveTo(cx + 10.2, 73.0)
        p.lineTo(cx + 12.3, 70.9)
        p.lineTo(cx + 16.0, 75.1)
        c.drawPath(p, stroke=1, fill=0)
        c.restoreState()
        c.setFont("SansBold", 8.6)
        c.setFillColor(white)
        c.drawString(cx + 25, 76, dtitle)
        c.setFont("Sans", 7.4)
        c.setFillColor(TEXT_SLATE)
        c.drawString(cx + 25, 63, dsub)
        cx += 214

    c.showPage()


def main():
    paths = [
        r"c:\Users\Shane\Documents\CartPulse-AI\docs\CodeToCart_Knights_CartPulseAI_PitchDeck.pdf",
        r"c:\Users\Shane\Documents\CodeToCart_Knights_CartPulseAI_PitchDeck.pdf",
    ]
    for out_path in paths:
        c = canvas.Canvas(out_path, pagesize=(W, H))
        c.setTitle("CartPulse AI - Code to Cart Hackathon Pitch Deck | Team Knights")
        c.setAuthor("Team Knights (Surya Prakash B, Dhakshan)")
        c.setSubject("Code to Cart: AI x E-Commerce Hackathon - Final Buildathon Pitch Deck")
        build_slide_1(c)
        build_slide_2(c)
        build_slide_3(c)
        build_slide_4(c)
        build_slide_5(c)
        build_slide_6(c)
        c.save()
        print("Generated:", out_path)


if __name__ == "__main__":
    main()
