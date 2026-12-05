#!/usr/bin/env python3
"""
Generates a large collection of text-free photo-booth stickers.

Why a generator
---------------
The collection is 100+ designs across 10 groups. Hand-writing each SVG would
mean 100 chances to drift in canvas size, stroke weight and corner treatment,
which is exactly how the earlier sets ended up looking unrelated. Here every
sticker is composed from the same small vocabulary of helpers, so the whole set
shares one visual language by construction.

Two rules the generator enforces
--------------------------------
1. **No text.** The run fails if any emitted SVG contains a `<text>` element or
   a font-family, so a sticker can never ship lettering the guest did not pick.
2. **One canvas.** Every sticker is 240x240, the box the editor and the
   renderer already agree on (`STICKER_BASE_SIZE_RATIO`).

Run from the repository root:

    python scripts/generate_sticker_collection.py
"""
from __future__ import annotations

import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STICKERS_DIR = os.path.join(ROOT, "sticker-artwork", "stickers")
CATALOG = os.path.join(ROOT, "sticker-artwork", "catalog.json")

SIZE = 240
TAU = math.pi * 2

# Every generated sticker, as (slug, display name, category, svg).
STICKERS: list = []


# --------------------------------------------------------------------------
# The shared vocabulary
# --------------------------------------------------------------------------
def svg(body: str, defs: str = "") -> str:
    """Wraps a body in the one canvas every sticker uses."""
    defs_block = f"\n  <defs>{defs}</defs>\n" if defs else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" '
        f'width="{SIZE}" height="{SIZE}">\n  {defs_block}  {body}\n</svg>\n'
    )


def shadow(colour: str = "#0f172a", opacity: float = 0.2, dy: int = 5, blur: int = 6) -> str:
    return (
        f'<filter id="sh" x="-25%" y="-25%" width="150%" height="150%">'
        f'<feDropShadow dx="0" dy="{dy}" stdDeviation="{blur}" '
        f'flood-color="{colour}" flood-opacity="{opacity}"/></filter>'
    )


def linear(stops: list, x1=0, y1=0, x2=0, y2=1, gid="g") -> str:
    body = "".join(
        f'<stop offset="{int(off * 100)}%" stop-color="{colour}"/>' for off, colour in stops
    )
    return f'<linearGradient id="{gid}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{body}</linearGradient>'


def radial(stops: list, gid="r", cx=0.5, cy=0.38, r=0.62) -> str:
    body = "".join(
        f'<stop offset="{int(off * 100)}%" stop-color="{colour}"/>' for off, colour in stops
    )
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}">{body}</radialGradient>'


def heart(cx: float, cy: float, s: float, fill: str, stroke=None, sw: float = 3) -> str:
    """A heart - the most reused mark in the whole set."""
    d = (
        f"M {cx},{cy + s} C {cx - s * 1.3},{cy + s * 0.2} {cx - s * 0.9},{cy - s * 0.9} "
        f"{cx},{cy - s * 0.35} C {cx + s * 0.9},{cy - s * 0.9} {cx + s * 1.3},{cy + s * 0.2} "
        f"{cx},{cy + s} Z"
    )
    paint = f'fill="{fill}"'
    if stroke:
        paint += f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"'
    return f'<path d="{d}" {paint}/>'


def star(cx: float, cy: float, r: float, fill: str, points: int = 5, inner: float = 0.45) -> str:
    coords = []
    for i in range(points * 2):
        rr = r if i % 2 == 0 else r * inner
        a = -math.pi / 2 + i * math.pi / points
        coords.append(f"{cx + math.cos(a) * rr:.1f},{cy + math.sin(a) * rr:.1f}")
    return f'<polygon points="{" ".join(coords)}" fill="{fill}"/>'


def sparkle(cx: float, cy: float, r: float, fill: str) -> str:
    return (
        f'<path d="M {cx},{cy - r} Q {cx + r * 0.16},{cy - r * 0.16} {cx + r},{cy} '
        f'Q {cx + r * 0.16},{cy + r * 0.16} {cx},{cy + r} '
        f'Q {cx - r * 0.16},{cy + r * 0.16} {cx - r},{cy} '
        f'Q {cx - r * 0.16},{cy - r * 0.16} {cx},{cy - r} Z" fill="{fill}"/>'
    )


def circle(cx: float, cy: float, r: float, fill: str, stroke=None, sw: float = 3, opacity: float = 1) -> str:
    paint = f'fill="{fill}"' + ("" if opacity >= 1 else f' fill-opacity="{opacity}"')
    if stroke:
        paint += f' stroke="{stroke}" stroke-width="{sw}"'
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" {paint}/>'


def ellipse(cx: float, cy: float, rx: float, ry: float, fill: str,
            stroke=None, sw: float = 3, rot: float = 0, opacity: float = 1) -> str:
    paint = f'fill="{fill}"' + ("" if opacity >= 1 else f' fill-opacity="{opacity}"')
    if stroke:
        paint += f' stroke="{stroke}" stroke-width="{sw}"'
    transform = f' transform="rotate({rot} {cx} {cy})"' if rot else ""
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" {paint}{transform}/>'


def rrect(x: float, y: float, w: float, h: float, r: float, fill: str,
          stroke=None, sw: float = 3, rot: float = 0, opacity: float = 1) -> str:
    paint = f'fill="{fill}"' + ("" if opacity >= 1 else f' fill-opacity="{opacity}"')
    if stroke:
        paint += f' stroke="{stroke}" stroke-width="{sw}"'
    transform = f' transform="rotate({rot} {x + w / 2} {y + h / 2})"' if rot else ""
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" {paint}{transform}/>'


def petal(cx: float, cy: float, r: float, fill: str, count: int = 5, spin: float = 0) -> str:
    out = []
    for i in range(count):
        a = spin + i * TAU / count
        px = cx + math.cos(a) * r * 0.55
        py = cy + math.sin(a) * r * 0.55
        out.append(
            f'<ellipse cx="{px:.1f}" cy="{py:.1f}" rx="{r * 0.5:.1f}" ry="{r * 0.3:.1f}" '
            f'fill="{fill}" transform="rotate({math.degrees(a):.1f} {px:.1f} {py:.1f})"/>'
        )
    return "".join(out)


def face(cx: float, cy: float, r: float, eye: str = "#1f2937",
         blush: str = "#fda4af", mouth: str = "o") -> str:
    """The shared kawaii face, so every creature reads as one family."""
    parts = [
        f'<circle cx="{cx - r * 0.38:.1f}" cy="{cy}" r="{r * 0.09:.1f}" fill="{eye}"/>',
        f'<circle cx="{cx + r * 0.38:.1f}" cy="{cy}" r="{r * 0.09:.1f}" fill="{eye}"/>',
        f'<ellipse cx="{cx - r * 0.64:.1f}" cy="{cy + r * 0.3:.1f}" rx="{r * 0.16:.1f}" '
        f'ry="{r * 0.1:.1f}" fill="{blush}" opacity="0.7"/>',
        f'<ellipse cx="{cx + r * 0.64:.1f}" cy="{cy + r * 0.3:.1f}" rx="{r * 0.16:.1f}" '
        f'ry="{r * 0.1:.1f}" fill="{blush}" opacity="0.7"/>',
    ]
    if mouth == "o":
        parts.append(
            f'<ellipse cx="{cx}" cy="{cy + r * 0.34:.1f}" rx="{r * 0.12:.1f}" '
            f'ry="{r * 0.15:.1f}" fill="{eye}"/>'
        )
    else:
        parts.append(
            f'<path d="M {cx - r * 0.2:.1f},{cy + r * 0.26:.1f} '
            f'Q {cx},{cy + r * 0.48:.1f} {cx + r * 0.2:.1f},{cy + r * 0.26:.1f}" '
            f'fill="none" stroke="{eye}" stroke-width="{r * 0.08:.1f}" stroke-linecap="round"/>'
        )
    return "".join(parts)


def leaf_path(x: float, y: float, length: float, width: float, fill: str, rot: float = 0) -> str:
    """A pointed leaf, used across every botanical sticker."""
    return (
        f'<path d="M {x},{y} Q {x + length * 0.5},{y - width} {x + length},{y} '
        f'Q {x + length * 0.5},{y + width} {x},{y} Z" fill="{fill}" '
        f'transform="rotate({rot} {x} {y})"/>'
    )


def add(slug: str, name: str, category: str, body: str, defs: str = "") -> None:
    """Registers one sticker, wrapped in the soft shadow the existing set uses."""
    STICKERS.append(
        (slug, name, category, svg(f'<g filter="url(#sh)">{body}</g>', shadow() + defs))
    )


# ==========================================================================
# SECTIONS
# ==========================================================================


def nature() -> None:
    add("leaf-monstera", "Monstera Leaf", "nature",
        leaf_path(50, 120, 120, 46, "#4ade80", -20)
        + '<path d="M 92,100 L 92,140" stroke="#16a34a" stroke-width="5" stroke-linecap="round"/>'
        + leaf_path(120, 70, 80, 30, "#86efac", 25))

    add("leaf-eucalyptus", "Eucalyptus Sprig", "nature",
        '<path d="M 120,190 Q 118,110 122,60" stroke="#4d7c0f" stroke-width="6" fill="none" stroke-linecap="round"/>'
        + "".join(
            leaf_path(120, 70 + i * 20, 46, 15, "#65a30d" if i % 2 else "#84cc16", -32 if i % 2 else 32)
            for i in range(6)
        ))

    add("flower-wild-daisy", "Wild Daisy", "nature",
        petal(120, 105, 56, "#ffffff")
        + circle(120, 105, 24, "#fbbf24")
        + circle(120, 105, 12, "#f59e0b"))

    add("flower-lavender-bunch", "Lavender Bunch", "nature",
        '<path d="M 96,190 Q 110,150 120,110" stroke="#65a30d" stroke-width="5" fill="none" stroke-linecap="round"/>'
        '<path d="M 144,190 Q 130,150 120,110" stroke="#65a30d" stroke-width="5" fill="none" stroke-linecap="round"/>'
        + "".join(
            f'<ellipse cx="{120 + (i - 3) * 9}" cy="{90 - abs(i - 3) * 8}" rx="9" ry="13" fill="#a78bfa"/>'
            for i in range(7)
        ))

    add("mushroom-spotted", "Spotted Mushroom", "nature",
        rrect(100, 120, 40, 74, 14, "#fef3c7", "#d6d3d1", 3)
        + '<path d="M 40,120 Q 120,26 200,120 Z" fill="#dc2626"/>'
        + circle(76, 92, 11, "#fff7ed") + circle(120, 72, 13, "#fff7ed") + circle(164, 94, 10, "#fff7ed")
        + ellipse(120, 160, 10, 7, "#fde68a"))

    add("bee-flower", "Busy Bee", "nature",
        petal(110, 120, 62, "#fbcfe8", 6)
        + circle(110, 120, 20, "#fbbf24")
        + ellipse(168, 96, 34, 22, "#fbbf24", "#92400e", 3, -18)
        + '<path d="M 148,80 Q 138,66 146,60" stroke="#1f2937" stroke-width="3" fill="none"/>'
        + '<path d="M 180,86 Q 192,72 186,66" stroke="#1f2937" stroke-width="3" fill="none"/>'
        + '<rect x="150" y="92" width="36" height="9" fill="#1f2937" transform="rotate(-18 168 96)"/>')

    add("snail-slow", "Snail", "nature",
        '<path d="M 30,160 Q 30,120 70,120 L 140,120" stroke="#fde68a" stroke-width="26" fill="none" stroke-linecap="round"/>'
        + circle(176, 108, 44, "#d6b98c", "#a16207", 4)
        + circle(176, 108, 22, "#f5e6c8")
        + circle(140, 78, 6, "#a16207") + circle(206, 92, 6, "#a16207")
        + '<path d="M 150,66 L 140,44" stroke="#a16207" stroke-width="5" stroke-linecap="round"/>'
        + '<path d="M 186,62 L 196,40" stroke="#a16207" stroke-width="5" stroke-linecap="round"/>')

    add("cactus-friend", "Cactus Friend", "nature",
        rrect(92, 96, 56, 106, 26, "#4ade80")
        + rrect(60, 124, 34, 40, 17, "#4ade80")
        + rrect(146, 132, 34, 32, 16, "#4ade80")
        + face(120, 130, 20)
        + circle(120, 82, 15, "#fb7185"))

    add("acorn-cute", "Little Acorn", "nature",
        '<path d="M 76,120 Q 120,68 164,120 Z" fill="#92400e"/>'
        + ellipse(120, 156, 46, 54, "#d6b98c")
        + ellipse(108, 142, 12, 20, "#f5e6c8", rot=-15)
        + '<path d="M 120,78 L 120,52" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>')

    add("mossy-log", "Mossy Log", "nature",
        rrect(40, 96, 160, 62, 30, "#a16207")
        + rrect(40, 96, 160, 26, 13, "#4ade80")
        + "".join(circle(70 + i * 22, 96, 14 - (i % 2) * 3, "#65a30d") for i in range(7))
        + circle(74, 136, 5, "#78350f") + circle(120, 128, 4, "#78350f") + circle(166, 140, 5, "#78350f"))

    add("butterfly-monarch", "Monarch Butterfly", "nature",
        '<path d="M 118,120 C 96,60 30,54 34,104 C 36,142 92,140 118,120 Z" fill="#f97316"/>'
        '<path d="M 122,120 C 144,60 210,54 206,104 C 204,142 148,140 122,120 Z" fill="#f97316"/>'
        '<path d="M 118,120 C 104,150 82,178 100,186 C 116,192 118,156 118,120 Z" fill="#ea580c"/>'
        '<path d="M 122,120 C 136,150 158,178 140,186 C 124,192 122,156 122,120 Z" fill="#ea580c"/>'
        + "".join(circle(70 + i * 4, 92 + i * 6, 7, "#1c1917") for i in range(4))
        + "".join(circle(170 - i * 4, 92 + i * 6, 7, "#1c1917") for i in range(4))
        + '<ellipse cx="120" cy="126" rx="8" ry="32" fill="#1c1917"/>'
        + '<path d="M 116,96 L 106,74" stroke="#1c1917" stroke-width="4" stroke-linecap="round"/>'
        + '<path d="M 124,96 L 134,74" stroke="#1c1917" stroke-width="4" stroke-linecap="round"/>')

    add("dewdrop-leaf", "Dewy Leaf", "nature",
        leaf_path(46, 130, 130, 52, "#4ade80", -18)
        + ellipse(150, 84, 18, 24, "#bae6fd", "#7dd3fc", 3, 20)
        + circle(144, 78, 6, "#ffffff")
        + sparkle(96, 74, 16, "#fef08a"))

    add("campfire-stones", "Campfire", "nature",
        "".join(ellipse(70 + i * 25, 176, 20, 13, "#78716c") for i in range(4))
        + '<path d="M 92,172 L 148,172 L 138,116 L 102,116 Z" fill="#f97316"/>'
        + '<path d="M 104,172 L 136,172 L 130,138 L 110,138 Z" fill="#fbbf24"/>'
        + '<path d="M 120,120 L 120,70" stroke="#a16207" stroke-width="9" stroke-linecap="round"/>'
        + '<path d="M 96,78 L 144,78" stroke="#a16207" stroke-width="9" stroke-linecap="round"/>'
        + sparkle(84, 96, 14, "#fb923c") + sparkle(158, 88, 12, "#fb923c"))

    add("feather-fluff", "Soft Feather", "nature",
        '<path d="M 120,190 Q 108,120 120,60" stroke="#94a3b8" stroke-width="5" fill="none" stroke-linecap="round"/>'
        + "".join(
            f'<ellipse cx="{120 - 20 + i * 2}" cy="{72 + i * 12}" rx="{26 - i}" ry="9" '
            f'fill="#cbd5e1" transform="rotate(-24 {120 - 20 + i * 2} {72 + i * 12})"/>'
            for i in range(9)
        )
        + "".join(
            f'<ellipse cx="{120 + 20 - i * 2}" cy="{72 + i * 12}" rx="{26 - i}" ry="9" '
            f'fill="#e2e8f0" transform="rotate(24 {120 + 20 - i * 2} {72 + i * 12})"/>'
            for i in range(9)
        ))

    add("starfall-wish", "Falling Star", "nature",
        '<path d="M 52,52 L 150,150" stroke="#fef08a" stroke-width="7" stroke-linecap="round" opacity="0.75"/>'
        + star(162, 162, 52, "#fde047", 5, 0.42)
        + circle(152, 150, 8, "#fffbeb")
        + sparkle(74, 178, 15, "#fcd34d") + sparkle(198, 70, 12, "#fcd34d"))

    add("acorn-cap-hat", "Acorn Cap", "nature",
        '<path d="M 58,124 Q 120,60 182,124 Z" fill="#7c2d12"/>'
        + "".join(circle(84 + i * 24, 108 - (i % 2) * 10, 11, "#92400e") for i in range(4))
        + ellipse(120, 164, 46, 48, "#d6b98c")
        + face(120, 158, 24, mouth="smile"))


# ==========================================================================
# 2. OCEAN
# ==========================================================================
def ocean() -> None:
    add("whale-blue", "Gentle Whale", "ocean",
        '<path d="M 40,132 Q 120,60 200,132 Q 120,196 40,132 Z" fill="#3b82f6"/>'
        + '<path d="M 196,120 L 226,96 L 214,140 Z" fill="#2563eb"/>'
        + circle(96, 118, 6, "#0f172a")
        + '<path d="M 74,146 Q 84,158 94,146" stroke="#dbeafe" stroke-width="5" fill="none" stroke-linecap="round"/>'
        + circle(70, 188, 9, "#bae6fd") + circle(96, 200, 6, "#bae6fd"),
        linear([(0, "#60a5fa"), (1, "#1d4ed8")]))

    add("jellyfish-glow", "Glowing Jellyfish", "ocean",
        '<path d="M 66,124 Q 66,52 120,52 Q 174,52 174,124 Z" fill="#f0abfc" opacity="0.9"/>'
        + "".join(
            f'<path d="M {86 + i * 23},124 Q {80 + i * 23},158 {88 + i * 23},190" '
            f'stroke="#f0abfc" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.8"/>'
            for i in range(3)
        )
        + circle(100, 92, 6, "#fbcfe8") + circle(140, 100, 5, "#fbcfe8"),
        radial([(0, "#f5d0fe"), (1, "#c084fc")], "jelly"))

    add("seashell-pink", "Rose Seashell", "ocean",
        '<path d="M 120,190 Q 44,150 60,96 Q 90,64 120,60 Q 150,64 180,96 Q 196,150 120,190 Z" fill="#fbcfe8"/>'
        + "".join(
            f'<path d="M 120,190 L {120 + (i - 3) * 20},78" stroke="#f9a8d4" stroke-width="4"/>'
            for i in range(7)
        )
        + circle(120, 70, 12, "#f472b6"))

    add("starfish-coral", "Coral Starfish", "ocean",
        "".join(
            f'<ellipse cx="{120 + math.cos(i * TAU / 5) * 46}" cy="{120 + math.sin(i * TAU / 5) * 46}" '
            f'rx="30" ry="24" fill="#fb7185" transform="rotate({math.degrees(i * TAU / 5)} '
            f'{120 + math.cos(i * TAU / 5) * 46:.0f} {120 + math.sin(i * TAU / 5) * 46:.0f})"/>'
            for i in range(5)
        )
        + circle(120, 120, 22, "#fecdd3")
        + "".join(circle(120 + math.cos(i * TAU / 5) * 9, 120 + math.sin(i * TAU / 5) * 9, 4, "#fda4af") for i in range(5)))

    add("turtle-sea", "Sea Turtle", "ocean",
        ellipse(120, 120, 66, 54, "#34d399")
        + circle(120, 120, 34, "#6ee7b7")
        + circle(120, 120, 22, "#059669")
        + circle(52, 108, 18, "#34d399") + circle(188, 108, 18, "#34d399")
        + circle(120, 74, 5, "#064e3b") + circle(142, 84, 5, "#064e3b")
        + '<path d="M 120,66 L 120,48" stroke="#059669" stroke-width="4" stroke-linecap="round"/>'
        + '<ellipse cx="70" cy="160" rx="24" ry="14" fill="#34d399" transform="rotate(-30 70 160)"/>'
        + '<ellipse cx="170" cy="160" rx="24" ry="14" fill="#34d399" transform="rotate(30 170 160)"/>'
        + circle(46, 106, 4, "#065f46") + circle(194, 106, 4, "#065f46"))

    add("crab-sandy", "Sandy Crab", "ocean",
        ellipse(120, 138, 58, 44, "#fb7185")
        + circle(88, 84, 18, "#fb7185") + circle(152, 84, 18, "#fb7185")
        + circle(88, 82, 8, "#fff") + circle(152, 82, 8, "#fff")
        + circle(88, 82, 4, "#1f2937") + circle(152, 82, 4, "#1f2937")
        + '<path d="M 76,140 Q 56,150 62,172" stroke="#fb7185" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + '<path d="M 164,140 Q 184,150 178,172" stroke="#fb7185" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + '<path d="M 104,168 Q 120,182 136,168" stroke="#f43f5e" stroke-width="7" fill="none" stroke-linecap="round"/>')

    add("octopus-purple", "Purple Octopus", "ocean",
        ellipse(120, 96, 52, 44, "#a78bfa")
        + "".join(
            f'<path d="M {88 + i * 16},130 Q {74 + i * 16},168 {92 + i * 16},190" '
            f'stroke="#8b5cf6" stroke-width="13" fill="none" stroke-linecap="round"/>'
            for i in range(5)
        )
        + face(120, 92, 24, mouth="smile")
        + circle(98, 64, 7, "#c4b5fd") + circle(142, 64, 7, "#c4b5fd"))

    add("coral-branch", "Sea Coral", "ocean",
        '<path d="M 120,196 L 120,120" stroke="#fb7185" stroke-width="12" stroke-linecap="round"/>'
        + '<path d="M 120,150 L 84,112" stroke="#fb7185" stroke-width="10" stroke-linecap="round"/>'
        + '<path d="M 120,150 L 156,112" stroke="#fb7185" stroke-width="10" stroke-linecap="round"/>'
        + '<path d="M 84,112 L 70,88" stroke="#fda4af" stroke-width="8" stroke-linecap="round"/>'
        + '<path d="M 156,112 L 170,88" stroke="#fda4af" stroke-width="8" stroke-linecap="round"/>'
        + circle(120, 200, 16, "#fecdd3") + circle(68, 84, 10, "#fecdd3") + circle(172, 84, 10, "#fecdd3"))

    add("pearl-shell", "Pearl in Shell", "ocean",
        '<path d="M 120,178 Q 52,150 66,104 Q 96,72 120,68 Q 144,72 174,104 Q 188,150 120,178 Z" fill="#fda4af"/>'
        + "".join(f'<path d="M 120,178 L {96 + i * 16},92" stroke="#fb7185" stroke-width="4"/>' for i in range(7))
        + circle(120, 118, 34, "#fdf2f8")
        + circle(108, 108, 11, "#ffffff")
        + circle(120, 118, 22, "#f8fafc", "#e2e8f0", 2))

    add("wave-splash", "Splash Wave", "ocean",
        '<path d="M 26,150 Q 60,112 96,150 Q 130,186 166,150 Q 196,120 216,146 L 216,196 L 26,196 Z" fill="#38bdf8"/>'
        + '<path d="M 26,150 Q 60,112 96,150" stroke="#7dd3fc" stroke-width="6" fill="none" stroke-linecap="round"/>'
        + circle(58, 88, 9, "#bae6fd") + circle(96, 62, 7, "#bae6fd") + circle(134, 84, 11, "#bae6fd"))

    add("anchor-navy", "Navy Anchor", "ocean",
        circle(120, 56, 16, "none", "#1e3a8a", 9)
        + '<path d="M 120,72 L 120,180" stroke="#1e3a8a" stroke-width="11" stroke-linecap="round"/>'
        + '<path d="M 88,104 L 152,104" stroke="#1e3a8a" stroke-width="11" stroke-linecap="round"/>'
        + '<path d="M 70,146 Q 70,196 120,196 Q 170,196 170,146" stroke="#1e3a8a" stroke-width="11" fill="none" stroke-linecap="round"/>'
        + sparkle(176, 82, 14, "#93c5fd") + sparkle(64, 118, 11, "#93c5fd"))

    add("dolphin-leap", "Leaping Dolphin", "ocean",
        '<path d="M 40,168 Q 96,52 176,96 Q 132,112 118,164 Z" fill="#60a5fa"/>'
        + '<path d="M 176,96 L 214,74 L 196,124 Z" fill="#3b82f6"/>'
        + '<path d="M 116,164 L 104,196 L 140,178 Z" fill="#3b82f6"/>'
        + circle(84, 100, 5, "#0f172a")
        + '<path d="M 66,112 Q 78,124 90,110" stroke="#dbeafe" stroke-width="4" fill="none" stroke-linecap="round"/>'
        + sparkle(200, 150, 16, "#bae6fd") + sparkle(214, 190, 11, "#bae6fd"))

    add("tropical-fish", "Tropical Fish", "ocean",
        '<path d="M 50,120 Q 110,66 168,120 Q 110,174 50,120 Z" fill="#fb923c"/>'
        + '<path d="M 168,120 L 210,88 L 200,152 Z" fill="#f97316"/>'
        + '<path d="M 110,74 Q 122,120 110,166" stroke="#fdba74" stroke-width="7" fill="none"/>'
        + circle(80, 112, 7, "#fff7ed")
        + circle(80, 112, 4, "#1f2937")
        + circle(110, 104, 5, "#fff7ed") + circle(134, 100, 5, "#fff7ed"))

    add("bubble-trail", "Bubble Trail", "ocean",
        "".join(
            circle(74 + i * 20, 176 - i * 34, 10 + i * 3, "#bae6fd", "#7dd3fc", 3)
            for i in range(5)
        )
        + circle(178, 40, 8, "#e0f2fe", "#7dd3fc", 2))


# ==========================================================================
# 3. COFFEE & BAKERY
# ==========================================================================
def coffee() -> None:
    add("latte-cup", "Latte Cup", "coffee",
        '<path d="M 168,110 Q 206,120 168,146" stroke="#fef3c7" stroke-width="11" fill="none" stroke-linecap="round"/>'
        + '<path d="M 66,88 L 176,88 L 166,178 Q 120,192 76,178 Z" fill="#ffffff"/>'
        + '<path d="M 70,120 L 172,120 L 168,152 Q 120,164 74,152 Z" fill="#a16207"/>'
        + '<ellipse cx="121" cy="122" rx="34" ry="9" fill="#d6b98c"/>'
        + '<path d="M 104,120 Q 112,110 120,120 Q 128,110 136,120" stroke="#fef3c7" stroke-width="5" fill="none" stroke-linecap="round"/>'
        + rrect(60, 186, 122, 14, 7, "#e7e5e4"))

    add("cappuccino-foam", "Cappuccino", "coffee",
        '<path d="M 62,92 L 178,92 L 168,180 Q 120,194 72,180 Z" fill="#f5f5f4"/>'
        + '<ellipse cx="120" cy="92" rx="58" ry="18" fill="#d6b98c"/>'
        + '<ellipse cx="120" cy="90" rx="44" ry="13" fill="#f5e6c8"/>'
        + heart(120, 88, 15, "#ffffff")
        + '<path d="M 176,114 Q 212,124 176,150" stroke="#f5f5f4" stroke-width="10" fill="none" stroke-linecap="round"/>')

    add("croissant", "Butter Croissant", "coffee",
        '<path d="M 40,150 Q 60,72 120,68 Q 180,72 200,150 Q 160,176 120,172 Q 80,176 40,150 Z" fill="#f59e0b"/>'
        + "".join(
            f'<path d="M {78 + i * 28},74 Q {66 + i * 28},124 {78 + i * 28},166" '
            f'stroke="#d97706" stroke-width="6" fill="none"/>'
            for i in range(3)
        )
        + '<path d="M 44,150 Q 120,132 196,150" stroke="#fbbf24" stroke-width="7" fill="none"/>')

    add("baguette-bread", "Baguette", "coffee",
        '<rect x="44" y="104" width="152" height="34" rx="17" fill="#d97706" transform="rotate(-16 120 121)"/>'
        + "".join(
            f'<path d="M {76 + i * 34},96 L {64 + i * 34},146" stroke="#b45309" stroke-width="7" '
            f'stroke-linecap="round" transform="rotate(-16 120 121)"/>'
            for i in range(3)
        ))

    add("donut-glaze", "Glazed Donut", "coffee",
        circle(120, 124, 74, "#f59e0b")
        + circle(120, 124, 28, "#fff7ed")
        + '<path d="M 56,96 Q 96,72 132,84 Q 168,96 178,74" stroke="#fcd34d" stroke-width="16" fill="none" stroke-linecap="round"/>'
        + "".join(
            f'<rect x="{70 + i * 28}" y="{80 + (i % 3) * 34}" width="7" height="14" rx="3" '
            f'fill="#f43f5e" transform="rotate({i * 37} {73 + i * 28} {87 + (i % 3) * 34})"/>'
            for i in range(8)
        )
        + '<path d="M 74,88 L 74,102" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>'
        + '<path d="M 150,146 L 150,160" stroke="#a855f7" stroke-width="7" stroke-linecap="round"/>')

    add("macaron-stack", "Macaron Stack", "coffee",
        "".join(
            rrect(64, 150 - i * 42, 112, 34, 17, ["#fbcfe8", "#bbf7d0", "#fde68a"][i % 3])
            + f'<rect x="64" y="{150 - i * 42}" width="112" height="9" fill="{"#f9a8d4" if i % 3 == 0 else "#86efac" if i % 3 == 1 else "#fcd34d"}"/>'
            for i in range(3)
        ))

    add("tea-teapot", "Teapot", "coffee",
        '<ellipse cx="120" cy="140" rx="66" ry="54" fill="#bae6fd"/>'
        + '<path d="M 176,124 Q 214,132 196,168" stroke="#bae6fd" stroke-width="13" fill="none" stroke-linecap="round"/>'
        + '<path d="M 64,120 Q 30,128 44,160" stroke="#bae6fd" stroke-width="13" fill="none" stroke-linecap="round"/>'
        + '<ellipse cx="120" cy="88" rx="20" ry="9" fill="#7dd3fc"/>'
        + '<path d="M 104,76 Q 120,54 136,76" stroke="#7dd3fc" stroke-width="8" fill="none" stroke-linecap="round"/>'
        + '<ellipse cx="120" cy="148" rx="34" ry="20" fill="#ffffff" opacity="0.55"/>')

    add("honey-jar", "Honey Jar", "coffee",
        rrect(70, 96, 100, 104, 22, "#f59e0b")
        + rrect(80, 70, 80, 30, 10, "#d97706")
        + '<path d="M 76,132 L 164,132" stroke="#fcd34d" stroke-width="9"/>'
        + '<path d="M 84,104 L 156,104" stroke="#fde68a" stroke-width="6" opacity="0.7"/>'
        + '<path d="M 200,110 L 214,124 L 200,138" stroke="#d97706" stroke-width="7" fill="none" stroke-linecap="round"/>')

    add("waffle-stack", "Waffle Stack", "coffee",
        rrect(60, 108, 120, 86, 14, "#f59e0b")
        + "".join(
            f'<path d="M {78 + i * 22},118 L {78 + i * 22},184" stroke="#b45309" stroke-width="5"/>'
            for i in range(4)
        )
        + "".join(
            f'<path d="M 70,{130 + i * 18} L 170,{130 + i * 18}" stroke="#b45309" stroke-width="5"/>'
            for i in range(3)
        )
        + '<path d="M 66,104 Q 120,60 174,104 Z" fill="#fef3c7"/>'
        + circle(120, 78, 12, "#f43f5e")
        + '<ellipse cx="120" cy="72" rx="34" ry="9" fill="#fda4af" transform="rotate(-8 120 72)"/>')

    add("espresso-shot", "Espresso Shot", "coffee",
        '<path d="M 74,96 L 166,96 L 156,182 Q 120,194 84,182 Z" fill="#ffffff"/>'
        + '<ellipse cx="120" cy="96" rx="46" ry="15" fill="#fef3c7"/>'
        + '<ellipse cx="120" cy="96" rx="34" ry="10" fill="#451a03"/>'
        + circle(104, 96, 9, "#c2410c") + circle(134, 100, 7, "#a16207")
        + '<ellipse cx="120" cy="196" rx="62" ry="12" fill="#e7e5e4"/>'
        + '<path d="M 78,168 L 96,148" stroke="#fbbf24" stroke-width="6" stroke-linecap="round"/>'
        + '<path d="M 162,168 L 144,148" stroke="#fbbf24" stroke-width="6" stroke-linecap="round"/>')

    add("cookie-chocolate", "Choco Chip Cookie", "coffee",
        circle(120, 124, 76, "#d97706")
        + "".join(
            f'<circle cx="{86 + (i * 37) % 74}" cy="{104 + (i * 53) % 60}" r="{9 + i % 3 * 2}" fill="#451a03"/>'
            for i in range(6)
        )
        + sparkle(76, 76, 14, "#fbbf24"))

    add("pancake-stack", "Pancake Stack", "coffee",
        "".join(
            ellipse(120, 158 - i * 26, 68, 20, "#f59e0b")
            + f'<ellipse cx="120" cy="{152 - i * 26}" rx="68" ry="18" fill="#fbbf24"/>'
            for i in range(3)
        )
        + '<path d="M 96,62 Q 88,44 100,34" stroke="#fb923c" stroke-width="7" fill="none" stroke-linecap="round"/>'
        + circle(140, 44, 13, "#dc2626")
        + '<path d="M 124,36 Q 140,22 156,36" stroke="#22c55e" stroke-width="6" fill="none" stroke-linecap="round"/>')

    add("matcha-swell", "Iced Matcha", "coffee",
        '<path d="M 74,86 L 166,86 L 156,186 Q 120,198 84,186 Z" fill="#e7e5e4" opacity="0.75"/>'
        + '<path d="M 78,124 L 162,124 L 156,186 Q 120,196 84,186 Z" fill="#84cc16"/>'
        + "".join(circle(96 + i * 26, 148 + (i % 2) * 18, 10, "#ffffff", "#d9f99d", 2) for i in range(4))
        + '<path d="M 74,86 L 166,86 L 160,116 L 80,116 Z" fill="#a3e635"/>'
        + '<path d="M 100,80 L 96,196" stroke="#65a30d" stroke-width="7" stroke-linecap="round" opacity="0.8"/>')


# ==========================================================================
# 4. TRAVEL & ADVENTURE
# ==========================================================================
def travel() -> None:
    add("airplane-window", "Airplane Window", "travel",
        '<circle cx="120" cy="124" r="82" fill="#e2e8f0" stroke="#94a3b8" stroke-width="10"/>'
        + '<circle cx="120" cy="124" r="62" fill="#bae6fd"/>'
        + '<ellipse cx="92" cy="98" rx="24" ry="14" fill="#ffffff" opacity="0.6" transform="rotate(-24 92 98)"/>'
        + '<ellipse cx="154" cy="150" rx="18" ry="10" fill="#ffffff" opacity="0.5" transform="rotate(-24 154 150)"/>'
        + circle(80, 100, 5, "#94a3b8") + circle(80, 148, 5, "#94a3b8"),
        radial([(0, "#e0f2fe"), (1, "#7dd3fc")], "sky"))

    add("hot-air-balloon", "Hot Air Balloon", "travel",
        '<ellipse cx="120" cy="96" rx="56" ry="62" fill="#f87171"/>'
        + '<path d="M 96,44 Q 120,116 144,44" fill="#fbbf24"/>'
        + '<path d="M 82,70 Q 120,128 158,70" fill="#38bdf8"/>'
        + rrect(98, 152, 44, 34, 8, "#a16207")
        + '<path d="M 100,152 L 92,176" stroke="#78350f" stroke-width="4"/>'
        + '<path d="M 140,152 L 148,176" stroke="#78350f" stroke-width="4"/>'
        + circle(120, 96, 12, "#ffffff", "#dc2626", 3))

    add("mountain-peaks", "Mountain Peaks", "travel",
        '<path d="M 24,186 L 88,74 L 132,186 Z" fill="#64748b"/>'
        + '<path d="M 88,74 L 112,112 L 100,118 L 78,108 Z" fill="#f1f5f9"/>'
        + '<path d="M 104,186 L 168,96 L 216,186 Z" fill="#475569"/>'
        + '<path d="M 168,96 L 190,128 L 178,134 L 158,124 Z" fill="#e2e8f0"/>'
        + '<circle cx="200" cy="52" r="20" fill="#fde047"/>'
        + '<ellipse cx="120" cy="192" rx="112" ry="14" fill="#d1fae5"/>')

    add("compass-rose", "Compass Rose", "travel",
        circle(120, 120, 82, "#fef3c7", "#d97706", 8)
        + star(120, 120, 62, "#dc2626", 4, 0.22)
        + circle(120, 120, 14, "#1e293b")
        + circle(120, 120, 6, "#f8fafc")
        + "".join(
            f'<rect x="116" y="52" width="8" height="10" fill="#78716c" '
            f'transform="rotate({i * 45} 120 120)"/>'
            for i in range(8)
        ))

    add("suitcase-retro", "Vintage Suitcase", "travel",
        rrect(42, 84, 156, 110, 18, "#b45309")
        + rrect(42, 120, 156, 16, 4, "#92400e")
        + rrect(96, 68, 48, 22, 10, "#78350f")
        + rrect(76, 156, 26, 18, 5, "#fcd34d")
        + rrect(138, 156, 26, 18, 5, "#fcd34d")
        + "".join(circle(66 + i * 22, 172, 3, "#78350f") for i in range(6)))

    add("beach-umbrella", "Beach Umbrella", "travel",
        '<path d="M 32,120 Q 120,20 208,120 Z" fill="#fb7185"/>'
        + '<path d="M 74,120 Q 120,44 166,120 Z" fill="#fecdd3"/>'
        + '<path d="M 120,42 L 120,120" stroke="#be123c" stroke-width="4" opacity="0.35"/>'
        + '<path d="M 120,120 L 120,200" stroke="#a16207" stroke-width="9" stroke-linecap="round"/>'
        + '<ellipse cx="120" cy="204" rx="56" ry="12" fill="#fef3c7"/>')

    add("road-trip-car", "Road Trip Car", "travel",
        '<path d="M 44,158 L 58,116 Q 66,100 88,100 L 152,100 Q 174,100 182,116 L 196,158 Z" fill="#ef4444"/>'
        + '<path d="M 76,108 L 106,108 L 106,138 L 66,138 Z" fill="#bae6fd"/>'
        + '<path d="M 116,108 L 148,108 Q 160,108 164,122 L 170,138 L 116,138 Z" fill="#bae6fd"/>'
        + circle(80, 164, 18, "#1f2937") + circle(160, 164, 18, "#1f2937")
        + circle(80, 164, 7, "#e5e7eb") + circle(160, 164, 7, "#e5e7eb")
        + '<rect x="188" y="132" width="14" height="8" rx="3" fill="#fde047"/>')

    add("souvenir-map", "Folded Map", "travel",
        '<path d="M 40,72 L 120,60 L 200,72 L 200,178 L 120,166 L 40,178 Z" fill="#fef3c7" stroke="#d97706" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="M 120,60 L 120,166" stroke="#d97706" stroke-width="5"/>'
        + '<path d="M 62,120 Q 92,96 120,116 Q 148,136 178,110" stroke="#22c55e" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="12 9"/>'
        + circle(74, 140, 8, "#ef4444")
        + '<path d="M 74,140 L 74,166" stroke="#ef4444" stroke-width="4"/>')

    add("hot-spring-steam", "Hot Spring", "travel",
        '<ellipse cx="120" cy="176" rx="88" ry="34" fill="#67e8f9"/>'
        + '<ellipse cx="120" cy="172" rx="60" ry="20" fill="#a5f3fc"/>'
        + '<path d="M 76,124 Q 60,96 84,74" stroke="#ffffff" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.8"/>'
        + '<path d="M 110,116 Q 96,84 118,58" stroke="#ffffff" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.8"/>'
        + '<path d="M 148,128 Q 134,100 156,80" stroke="#ffffff" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.7"/>'
        + leaf_path(46, 168, 52, 20, "#4ade80", -30)
        + leaf_path(196, 172, 48, 18, "#22c55e", 210))

    add("lighthouse-beam", "Lighthouse", "travel",
        '<path d="M 92,96 L 148,96 L 162,196 L 78,196 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="4"/>'
        + '<path d="M 86,132 L 154,132" stroke="#ef4444" stroke-width="16"/>'
        + '<path d="M 82,166 L 158,166" stroke="#ef4444" stroke-width="16"/>'
        + rrect(88, 66, 64, 30, 6, "#334155")
        + circle(120, 81, 11, "#fde047")
        + '<path d="M 152,72 L 214,50 L 214,114 Z" fill="#fde047" opacity="0.45"/>')

    add("camp-tent", "Camp Tent", "travel",
        '<path d="M 28,182 L 120,60 L 212,182 Z" fill="#ef4444"/>'
        + '<path d="M 120,60 L 120,182" stroke="#b91c1c" stroke-width="6"/>'
        + '<path d="M 96,182 L 120,116 L 144,182 Z" fill="#7f1d1d"/>'
        + '<ellipse cx="120" cy="186" rx="98" ry="14" fill="#4ade80"/>'
        + star(212, 62, 20, "#fde047")
        + circle(48, 70, 4, "#fde047") + circle(72, 46, 4, "#fde047"))

    add("binoculars", "Binoculars", "travel",
        rrect(56, 84, 52, 104, 16, "#334155")
        + rrect(132, 84, 52, 104, 16, "#334155")
        + rrect(104, 100, 32, 40, 8, "#1e293b")
        + circle(82, 88, 18, "#64748b") + circle(158, 88, 18, "#64748b")
        + circle(82, 88, 10, "#bae6fd") + circle(158, 88, 10, "#bae6fd")
        + circle(78, 84, 4, "#ffffff") + circle(154, 84, 4, "#ffffff"))

    add("postmark-swirl", "Postmark", "travel",
        circle(120, 120, 72, "none", "#dc2626", 7)
        + "".join(
            f'<path d="M {120 + math.cos(i * TAU / 5) * 48:.0f},{120 + math.sin(i * TAU / 5) * 48:.0f} '
            f'L {120 + math.cos(i * TAU / 5 + 0.5) * 48:.0f},{120 + math.sin(i * TAU / 5 + 0.5) * 48:.0f}" '
            f'stroke="#dc2626" stroke-width="6"/>'
            for i in range(5)
        )
        + circle(120, 120, 16, "#dc2626")
        + "".join(f'<path d="M {40 + i * 22},206 L {40 + i * 22},182" stroke="#1e40af" stroke-width="5"/>' for i in range(8)))


# ==========================================================================
# 5. RETRO TECH
# ==========================================================================
def retro_tech() -> None:
    add("floppy-disk", "Floppy Disk", "retro_tech",
        '<path d="M 52,60 L 188,60 L 188,180 L 52,180 Z" fill="#1e293b" stroke="#0f172a" stroke-width="5"/>'
        + rrect(88, 68, 64, 44, 4, "#94a3b8")
        + '<rect x="132" y="76" width="12" height="28" fill="#475569"/>'
        + rrect(70, 128, 100, 40, 4, "#e2e8f0")
        + rrect(88, 136, 64, 10, 3, "#94a3b8")
        + sparkle(186, 176, 14, "#22d3ee"))

    add("walkman", "Retro Walkman", "retro_tech",
        rrect(56, 68, 128, 118, 14, "#475569")
        + rrect(70, 84, 100, 40, 6, "#1e293b")
        + circle(94, 152, 16, "#94a3b8") + circle(146, 152, 16, "#94a3b8")
        + circle(94, 152, 6, "#334155") + circle(146, 152, 6, "#334155")
        + rrect(94, 96, 26, 16, 3, "#22d3ee")
        + '<path d="M 74,74 L 74,60" stroke="#0f172a" stroke-width="5"/>'
        + '<path d="M 166,74 L 176,60" stroke="#0f172a" stroke-width="5"/>'
        + sparkle(198, 54, 13, "#f472b6"))

    add("pixel-heart", "Pixel Heart", "retro_tech",
        '<path d="M 84,178 L 84,120 L 96,120 L 96,108 L 108,108 L 108,96 L 132,96 L 132,108 L 144,108 L 144,120 L 156,120 L 156,178 Z" fill="#f43f5e"/>'
        + "".join(
            f'<rect x="{96 + i * 12}" y="{132 + i * 12}" width="12" height="12" fill="#fb7185"/>'
            for i in range(4)
        )
        + sparkle(180, 70, 14, "#a855f7") + sparkle(56, 84, 12, "#22d3ee"))

    add("cassette-tape", "Cassette Tape", "retro_tech",
        rrect(40, 84, 160, 92, 12, "#1e293b", "#0f172a", 5)
        + rrect(56, 100, 128, 56, 6, "#e5e7eb")
        + circle(94, 128, 18, "#334155") + circle(146, 128, 18, "#334155")
        + circle(94, 128, 7, "#94a3b8") + circle(146, 128, 7, "#94a3b8")
        + rrect(106, 116, 28, 24, 3, "#9ca3af")
        + sparkle(198, 68, 15, "#f472b6") + sparkle(42, 196, 12, "#22d3ee"))

    add("joystick-retro", "Arcade Joystick", "retro_tech",
        rrect(64, 136, 112, 56, 12, "#334155")
        + circle(120, 164, 14, "#ef4444")
        + '<path d="M 120,138 L 120,80" stroke="#94a3b8" stroke-width="13" stroke-linecap="round"/>'
        + circle(120, 70, 24, "#f43f5e")
        + circle(112, 62, 8, "#fca5a5")
        + circle(188, 92, 18, "#fbbf24")
        + circle(188, 92, 7, "#fef3c7")
        + sparkle(52, 74, 15, "#a855f7"))

    add("cd-disc", "Shiny CD", "retro_tech",
        circle(120, 120, 84, "#e5e7eb", "#9ca3af", 4)
        + '<path d="M 76,68 Q 120,44 164,72" stroke="#ffffff" stroke-width="10" fill="none" opacity="0.85" stroke-linecap="round"/>'
        + '<path d="M 92,176 Q 128,192 158,168" stroke="#f9a8d4" stroke-width="9" fill="none" opacity="0.7" stroke-linecap="round"/>'
        + circle(120, 120, 26, "#d1d5db", "#9ca3af", 3)
        + circle(120, 120, 12, "#f3f4f6", "#9ca3af", 3))

    add("game-controller", "Retro Controller", "retro_tech",
        rrect(46, 96, 148, 74, 26, "#1e293b")
        + '<path d="M 76,110 L 76,156" stroke="#475569" stroke-width="12" stroke-linecap="round"/>'
        + '<path d="M 58,133 L 94,133" stroke="#475569" stroke-width="12" stroke-linecap="round"/>'
        + circle(158, 118, 11, "#ef4444")
        + circle(182, 140, 11, "#facc15")
        + circle(140, 146, 11, "#38bdf8")
        + circle(174, 172, 11, "#22c55e")
        + '<rect x="104" y="126" width="14" height="7" rx="3" fill="#64748b"/>'
        + '<rect x="108" y="130" width="6" height="4" rx="2" fill="#334155"/>')

    add("tv-retro", "Retro TV", "retro_tech",
        rrect(40, 68, 160, 120, 20, "#a16207")
        + rrect(58, 86, 96, 76, 12, "#1f293b")
        + '<path d="M 64,96 L 148,152" stroke="#ffffff" stroke-width="7" opacity="0.14"/>'
        + '<path d="M 64,152 L 148,96" stroke="#ffffff" stroke-width="7" opacity="0.14"/>'
        + circle(172, 106, 12, "#334155")
        + circle(172, 138, 12, "#334155")
        + rrect(160, 160, 28, 14, 4, "#78350f")
        + '<path d="M 60,196 L 90,196" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>'
        + '<path d="M 180,196 L 210,196" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>')

    add("vhs-tape", "VHS Tape", "retro_tech",
        rrect(44, 64, 152, 112, 10, "#111827", "#0f172a", 5)
        + rrect(62, 82, 116, 44, 5, "#f3f4f6")
        + '<path d="M 72,120 L 104,92" stroke="#ef4444" stroke-width="8" opacity="0.8"/>'
        + '<path d="M 104,120 L 136,92" stroke="#3b82f6" stroke-width="8" opacity="0.8"/>'
        + '<path d="M 136,120 L 168,92" stroke="#22c55e" stroke-width="8" opacity="0.8"/>'
        + circle(90, 152, 10, "#4b5563") + circle(150, 152, 10, "#4b5563"))

    add("robot-friend", "Retro Robot", "retro_tech",
        rrect(74, 92, 92, 92, 16, "#94a3b8", "#475569", 5)
        + rrect(96, 112, 48, 30, 8, "#1f293b")
        + circle(110, 127, 7, "#22d3ee") + circle(130, 127, 7, "#22d3ee")
        + '<path d="M 120,92 L 120,66" stroke="#475569" stroke-width="6"/>'
        + circle(120, 60, 10, "#ef4444")
        + rrect(58, 112, 18, 40, 8, "#64748b")
        + rrect(164, 112, 18, 40, 8, "#64748b")
        + '<path d="M 100,158 L 140,158" stroke="#475569" stroke-width="6" stroke-linecap="round"/>'
        + sparkle(206, 84, 15, "#f472b6"))

    add("keycap", "Glowing Keycap", "retro_tech",
        '<path d="M 58,104 L 58,72 Q 58,56 76,56 L 164,56 Q 182,56 182,72 L 182,104 Z" fill="#1e293b"/>'
        + '<path d="M 58,104 L 182,104 L 182,140 Q 182,158 164,158 L 76,158 Q 58,158 58,140 Z" fill="#334155"/>'
        + rrect(80, 116, 80, 16, 5, "#22d3ee")
        + sparkle(206, 88, 16, "#a855f7")
        + sparkle(40, 172, 13, "#22d3ee"))


# ==========================================================================
# 6. SPACE & COSMIC
# ==========================================================================
def space() -> None:
    add("rocket-launch", "Retro Rocket", "space",
        '<path d="M 120,34 Q 156,86 156,140 L 84,140 Q 84,86 120,34 Z" fill="#f1f5f9" stroke="#94a3b8" stroke-width="4"/>'
        + circle(120, 96, 18, "#38bdf8")
        + '<path d="M 84,120 L 56,166 L 84,156 Z" fill="#ef4444"/>'
        + '<path d="M 156,120 L 184,166 L 156,156 Z" fill="#ef4444"/>'
        + '<path d="M 104,140 L 120,196 L 136,140 Z" fill="#fb923c"/>'
        + '<path d="M 112,140 L 120,176 L 128,140 Z" fill="#fde047"/>'
        + sparkle(196, 66, 14, "#fde047") + sparkle(44, 96, 12, "#c4b5fd"))

    add("planet-ringed", "Ringed Planet", "space",
        ellipse(120, 120, 92, 26, "#fbbf24", rot=-18)
        + circle(120, 120, 54, "#a855f7")
        + '<path d="M 84,96 Q 120,78 156,100" stroke="#c084fc" stroke-width="9" fill="none" stroke-linecap="round" opacity="0.7"/>'
        + sparkle(200, 52, 15, "#fde047") + sparkle(48, 176, 12, "#e0e7ff"),
        radial([(0, "#c084fc"), (1, "#6d28d9")], "planet"))

    add("ufo-beam", "Saucer", "space",
        ellipse(120, 112, 84, 26, "#94a3b8")
        + '<path d="M 78,112 Q 80,68 120,68 Q 160,68 162,112 Z" fill="#cbd5e1"/>'
        + ellipse(120, 112, 26, 12, "#22d3ee")
        + "".join(
            f'<path d="M {96 + i * 16},132 L {88 + i * 16},196" stroke="#a78bfa" stroke-width="7" '
            f'opacity="0.6" stroke-linecap="round"/>'
            for i in range(4)
        )
        + sparkle(46, 74, 15, "#fde047") + sparkle(202, 92, 12, "#fde047"))

    add("astronaut-helmet", "Astronaut", "space",
        circle(120, 116, 68, "#e2e8f0", "#94a3b8", 6)
        + circle(120, 116, 50, "#1e293b")
        + circle(104, 100, 16, "#60a5fa")
        + face(120, 120, 22, eye="#e2e8f0", blush="#f472b6")
        + '<path d="M 96,62 Q 120,42 144,62" stroke="#cbd5e1" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + circle(200, 68, 7, "#fbbf24") + circle(200, 68, 4, "#fde68a"))

    add("comet-tail", "Shooting Comet", "space",
        '<path d="M 46,58 L 140,150" stroke="#fde68a" stroke-width="26" stroke-linecap="round" opacity="0.35"/>'
        + '<path d="M 52,64 L 136,148" stroke="#fef08a" stroke-width="16" stroke-linecap="round" opacity="0.6"/>'
        + circle(164, 166, 40, "#fbbf24")
        + circle(176, 158, 12, "#fef9c3")
        + sparkle(206, 208, 14, "#fcd34d") + sparkle(132, 202, 11, "#fde68a"))

    add("moon-crescent", "Crescent Moon", "space",
        circle(120, 120, 76, "#fde68a")
        + circle(148, 102, 66, "#f1f5f9")
        + circle(72, 74, 9, "#fef3c7") + circle(84, 168, 6, "#fef3c7") + circle(160, 172, 7, "#fef3c7")
        + sparkle(196, 76, 16, "#fbbf24")
        + sparkle(60, 128, 11, "#fef3c7"))

    add("galaxy-swirl", "Galaxy", "space",
        "".join(
            f'<ellipse cx="{120 + math.cos(i * TAU / 3) * 34}" cy="{120 + math.sin(i * TAU / 3) * 26}" '
            f'rx="52" ry="20" fill="{"#c084fc" if i % 2 == 0 else "#67e8f9"}" '
            f'transform="rotate({i * 60} 120 120)" opacity="0.85"/>'
            for i in range(3)
        )
        + circle(120, 120, 22, "#fef08a")
        + "".join(circle(60 + (i * 47) % 128, 56 + (i * 83) % 132, 3, "#ffffff") for i in range(14)))

    add("satellite-orbit", "Satellite", "space",
        rrect(96, 100, 48, 36, 8, "#cbd5e1", "#94a3b8", 4)
        + rrect(40, 104, 48, 28, 6, "#3b82f6")
        + rrect(152, 104, 48, 28, 6, "#3b82f6")
        + "".join(f'<path d="M {44 + i * 12},106 L {44 + i * 12},130" stroke="#93c5fd" stroke-width="3"/>' for i in range(4))
        + '<path d="M 120,100 L 120,72" stroke="#94a3b8" stroke-width="6"/>'
        + '<path d="M 112,72 Q 120,56 128,72" stroke="#f87171" stroke-width="5" fill="none"/>'
        + circle(190, 176, 12, "#f1f5f9")
        + sparkle(56, 60, 14, "#fde047"))

    add("nebula-cloud", "Nebula", "space",
        circle(92, 108, 48, "#7c3aed", opacity=0.55)
        + circle(140, 92, 40, "#ec4899", opacity=0.5)
        + circle(126, 136, 36, "#3b82f6", opacity=0.5)
        + circle(112, 116, 24, "#f0abfc", opacity=0.75)
        + "".join(circle(48 + (i * 41) % 150, 48 + (i * 67) % 150, 3, "#ffffff") for i in range(16))
        + sparkle(190, 176, 16, "#e9d5ff"))

    add("meteor-rocket", "Meteor", "space",
        '<path d="M 44,60 L 120,132" stroke="#fca5a5" stroke-width="20" stroke-linecap="round" opacity="0.6"/>'
        + circle(164, 168, 52, "#78716c", "#57534e", 5)
        + circle(146, 150, 12, "#a8a29e")
        + circle(186, 186, 9, "#a8a29e")
        + circle(150, 190, 7, "#a8a29e")
        + sparkle(206, 100, 15, "#fde047"))

    add("alien-orbit", "Friendly Alien", "space",
        ellipse(120, 108, 54, 62, "#a3e635")
        + ellipse(120, 132, 44, 40, "#4d7c0f")
        + ellipse(98, 100, 17, 25, "#1e293b", rot=-12)
        + ellipse(142, 100, 17, 25, "#1e293b", rot=12)
        + ellipse(98, 100, 8, 13, "#ffffff", rot=-12)
        + ellipse(142, 100, 8, 13, "#ffffff", rot=12)
        + '<path d="M 108,146 Q 120,156 132,146" stroke="#1e293b" stroke-width="5" fill="none" stroke-linecap="round"/>'
        + "".join(
            f'<path d="M {88 + i * 16},168 L {78 + i * 16},198" stroke="#a3e635" stroke-width="9" stroke-linecap="round"/>'
            for i in range(4)
        )
        + sparkle(200, 74, 15, "#fde047"))


# ==========================================================================
# 7. CRYSTAL & GEMSTONE
# ==========================================================================
def crystal() -> None:
    add("crystal-cluster", "Crystal Cluster", "crystal",
        '<path d="M 84,196 L 84,110 L 104,78 L 124,110 L 124,196 Z" fill="#a5f3fc" stroke="#67e8f9" stroke-width="4" stroke-linejoin="round"/>'
        + '<path d="M 130,196 L 130,140 L 146,116 L 162,140 L 162,196 Z" fill="#cffafe" stroke="#67e8f9" stroke-width="4" stroke-linejoin="round"/>'
        + '<path d="M 74,196 L 74,152 L 88,130 L 102,152 L 102,196 Z" fill="#e0f2fe" stroke="#a5f3fc" stroke-width="4" stroke-linejoin="round"/>'
        + '<path d="M 104,110 L 104,196" stroke="#22d3ee" stroke-width="3" opacity="0.5"/>'
        + sparkle(200, 84, 15, "#f0abfc") + sparkle(48, 108, 12, "#a5f3fc"))

    add("gem-diamond-cut", "Cut Gem", "crystal",
        '<path d="M 60,88 L 180,88 L 120,204 Z" fill="#67e8f9" stroke="#0891b2" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="M 60,88 L 90,44 L 150,44 L 180,88 Z" fill="#a5f3fc" stroke="#0891b2" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="M 90,44 L 120,88 L 104,196" fill="none" stroke="#0e7490" stroke-width="3" opacity="0.5"/>'
        + '<path d="M 150,44 L 120,88 L 138,196" fill="none" stroke="#0e7490" stroke-width="3" opacity="0.5"/>'
        + '<path d="M 60,88 L 180,88" stroke="#e0f2fe" stroke-width="4"/>'
        + sparkle(202, 66, 14, "#f0abfc"))

    add("amethyst-geode", "Amethyst Geode", "crystal",
        ellipse(120, 130, 84, 72, "#c4b5fd", "#8b5cf6", 6)
        + ellipse(120, 132, 62, 50, "#7c3aed")
        + "".join(
            f'<path d="M {76 + i * 30},158 L {92 + i * 30},120 L {108 + i * 30},158 Z" fill="#a78bfa"/>'
            for i in range(3)
        )
        + "".join(circle(84 + (i * 37) % 74, 108 + (i * 29) % 40, 5, "#ddd6fe") for i in range(7))
        + sparkle(196, 70, 14, "#c4b5fd"))

    add("pearl-necklace", "Pearl Strand", "crystal",
        "".join(
            f'<circle cx="{120 + math.cos(math.pi * 0.15 + i * (math.pi * 0.7) / 8) * 76}" '
            f'cy="{126 + math.sin(math.pi * 0.15 + i * (math.pi * 0.7) / 8) * 66}" r="15" fill="#fdf4e8" stroke="#d6d3d1" stroke-width="2"/>'
            for i in range(9)
        )
        + sparkle(120, 60, 17, "#fef3c7") + sparkle(60, 86, 12, "#fcd34d"))

    add("prism-light", "Prism", "crystal",
        '<path d="M 60,168 L 120,52 L 180,168 Z" fill="#e0f2fe" stroke="#7dd3fc" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="M 92,168 L 120,104 L 148,168 Z" fill="#a5f3fc" opacity="0.6"/>'
        + "".join(
            f'<path d="M 120,168 L {186 + i * 12},{200 - i * 14}" stroke="{["#f87171", "#fbbf24", "#4ade80", "#38bdf8", "#a855f7"][i]}" stroke-width="8" stroke-linecap="round"/>'
            for i in range(5)
        )
        + sparkle(120, 44, 14, "#fef9c3"))

    add("labradorite", "Labradorite", "crystal",
        '<path d="M 66,192 Q 60,110 120,64 Q 180,110 174,192 Z" fill="#94a3b8" stroke="#64748b" stroke-width="5"/>'
        + '<path d="M 80,176 Q 78,116 120,80" stroke="#c7d2fe" stroke-width="13" fill="none" opacity="0.8" stroke-linecap="round"/>'
        + '<path d="M 96,190 Q 100,140 128,108" stroke="#a5b4fc" stroke-width="9" fill="none" opacity="0.7" stroke-linecap="round"/>'
        + '<path d="M 120,120 Q 148,124 158,152" stroke="#c4b5fd" stroke-width="8" fill="none" opacity="0.7" stroke-linecap="round"/>'
        + sparkle(196, 78, 14, "#e0e7ff"))

    add("quartz-point", "Quartz Point", "crystal",
        '<path d="M 90,196 L 90,104 L 120,54 L 150,104 L 150,196 Z" fill="#fdf4ff" stroke="#c4b5fd" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="M 104,196 L 104,110 L 120,76 L 136,110 L 136,196 Z" fill="#e9d5ff" opacity="0.7"/>'
        + "".join(
            f'<path d="M {74 + i * 26},196 L {74 + i * 26},{160 + (i % 2) * 14}" stroke="#f5f3ff" stroke-width="7" stroke-linecap="round"/>'
            for i in range(4)
        )
        + sparkle(198, 84, 15, "#ddd6fe"))

    add("opal-slice", "Opal Slice", "crystal",
        ellipse(120, 124, 78, 66, "#e0e7ff", "#94a3b8", 5)
        + "".join(
            f'<ellipse cx="{84 + (i * 31) % 74}" cy="{100 + (i * 23) % 50}" rx="16" ry="11" '
            f'fill="{["#fca5a5", "#fde68a", "#a7f3d0", "#c4b5fd", "#fbcfe8"][i % 5]}" '
            f'transform="rotate({i * 27} {84 + (i * 31) % 74} {100 + (i * 23) % 50})"/>'
            for i in range(7)
        )
        + sparkle(198, 62, 15, "#ffffff"))

    add("star-gem", "Star Gem", "crystal",
        star(120, 120, 84, "#93c5fd", 5, 0.45)
        + star(120, 120, 54, "#dbeafe", 5, 0.45)
        + circle(120, 120, 20, "#3b82f6")
        + circle(112, 112, 7, "#ffffff")
        + "".join(sparkle(120 + math.cos(i * TAU / 5) * 96, 120 + math.sin(i * TAU / 5) * 96, 12, "#e0f2fe") for i in range(5)))


# ==========================================================================
# 8. PIXEL ARCADE
# ==========================================================================
def games() -> None:
    def px(x, y, w, h, colour):
        return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{colour}"/>'

    add("pixel-alien", "Pixel Alien", "games",
        px(84, 76, 72, 16, "#4ade80") + px(68, 92, 104, 16, "#4ade80")
        + px(68, 108, 104, 32, "#4ade80") + px(84, 140, 72, 16, "#4ade80")
        + px(84, 100, 16, 16, "#0f172a") + px(140, 100, 16, 16, "#0f172a")
        + px(100, 156, 40, 12, "#4ade80")
        + px(68, 172, 20, 12, "#4ade80") + px(152, 172, 20, 12, "#4ade80"))

    add("pixel-heart-arcade", "Pixel Heart", "games",
        px(72, 80, 32, 16, "#fb7185") + px(136, 80, 32, 16, "#fb7185")
        + px(64, 96, 112, 16, "#f43f5e") + px(64, 112, 112, 16, "#f43f5e")
        + px(72, 128, 96, 16, "#f43f5e") + px(88, 144, 64, 16, "#f43f5e")
        + px(104, 160, 32, 16, "#f43f5e") + px(120, 176, 16, 12, "#f43f5e")
        + px(84, 92, 12, 12, "#fecdd3"))

    add("pixel-coin", "Pixel Coin", "games",
        px(96, 68, 48, 16, "#fbbf24") + px(80, 84, 80, 16, "#f59e0b")
        + px(80, 100, 80, 48, "#f59e0b") + px(80, 148, 80, 16, "#f59e0b")
        + px(96, 164, 48, 16, "#d97706") + px(112, 96, 16, 48, "#fcd34d")
        + px(84, 88, 10, 10, "#fde68a"))

    add("pixel-mushroom", "Pixel Mushroom", "games",
        px(72, 88, 96, 16, "#ef4444") + px(56, 104, 128, 16, "#ef4444")
        + px(48, 120, 144, 16, "#ef4444") + px(64, 136, 112, 12, "#ef4444")
        + px(96, 148, 48, 48, "#fef3c7") + px(104, 156, 12, 12, "#1f2937")
        + px(124, 156, 12, 12, "#1f2937")
        + px(88, 88, 16, 16, "#fecaca") + px(136, 88, 16, 16, "#fecaca"))

    add("pixel-heartbreak", "Broken Pixel Heart", "games",
        px(64, 84, 32, 16, "#fb7185") + px(128, 84, 32, 16, "#fb7185")
        + px(56, 100, 56, 16, "#f43f5e") + px(112, 100, 56, 16, "#f43f5e")
        + px(64, 116, 40, 16, "#f43f5e") + px(120, 116, 40, 16, "#f43f5e")
        + px(88, 132, 24, 16, "#f43f5e") + px(112, 132, 24, 16, "#f43f5e")
        + "".join(px(80 + i * 12, 156 + i * 8, 8, 8, "#94a3b8") for i in range(6)))

    add("pixel-treasure", "Pixel Treasure", "games",
        px(64, 132, 112, 56, "#a16207") + px(56, 124, 128, 12, "#d97706")
        + px(112, 84, 16, 48, "#fbbf24") + px(88, 100, 64, 16, "#fbbf24")
        + "".join(px(96 + i * 16, 148, 12, 12, "#fcd34d") for i in range(3))
        + px(72, 152, 8, 8, "#fcd34d") + px(160, 152, 8, 8, "#fcd34d"))

    add("pixel-bomb", "Pixel Bomb", "games",
        px(88, 60, 64, 8, "#64748b") + px(80, 68, 80, 12, "#475569")
        + px(72, 80, 96, 80, "#1f2937") + px(64, 160, 112, 24, "#111827")
        + "".join(px(84 + i * 22, 96, 14, 14, "#facc15") for i in range(3))
        + "".join(px(90 + i * 20, 124, 12, 12, "#facc15") for i in range(3)))

    add("pixel-powerup", "Pixel Power-Up", "games",
        px(100, 60, 40, 12, "#e5e7eb") + px(88, 72, 64, 12, "#f8fafc")
        + px(88, 84, 64, 64, "#f8fafc") + px(100, 148, 40, 12, "#e5e7eb")
        + px(112, 92, 16, 16, "#ef4444") + px(112, 116, 16, 16, "#ef4444")
        + px(80, 160, 80, 12, "#e5e7eb"))

    add("pixel-spaceship", "Pixel Ship", "games",
        px(112, 60, 16, 40, "#22d3ee") + px(88, 96, 64, 24, "#22d3ee")
        + px(72, 120, 96, 16, "#0ea5e9") + px(88, 136, 64, 16, "#0284c7")
        + px(56, 120, 16, 16, "#38bdf8") + px(168, 120, 16, 16, "#38bdf8")
        + "".join(px(100 + i * 12, 152, 8, 12, "#fbbf24") for i in range(4))
        + px(116, 100, 8, 8, "#0f172a"))


# ==========================================================================
# 9. FLORAL & BOTANICAL
# ==========================================================================
def flowers() -> None:
    add("bouquet-wrapped", "Wrapped Bouquet", "flowers",
        '<path d="M 66,150 L 174,150 L 158,206 L 82,206 Z" fill="#d6b98c"/>'
        + "".join(
            f'<path d="M {120 - 40 + i * 20},150 L {120 - 30 + i * 20},108" stroke="#4d7c0f" stroke-width="5" stroke-linecap="round"/>'
            for i in range(5)
        )
        + petal(88, 92, 26, "#f472b6", 5)
        + petal(152, 92, 26, "#fb7185", 5)
        + petal(120, 78, 28, "#fce7f3", 5)
        + circle(88, 92, 8, "#fbbf24") + circle(152, 92, 8, "#fbbf24") + circle(120, 78, 8, "#fbbf24")
        + '<path d="M 100,150 L 120,178" stroke="#dc2626" stroke-width="7" stroke-linecap="round"/>')

    add("tulip-stem", "Tulip", "flowers",
        '<path d="M 120,206 L 120,110" stroke="#4d7c0f" stroke-width="7" stroke-linecap="round"/>'
        + leaf_path(118, 160, 48, 17, "#65a30d", 200)
        + leaf_path(122, 178, 44, 15, "#84cc16", 20)
        + '<path d="M 88,116 Q 88,66 120,60 Q 152,66 152,116 Q 120,102 88,116 Z" fill="#f43f5e"/>'
        + '<path d="M 96,104 Q 104,80 120,72" stroke="#fda4af" stroke-width="5" fill="none" stroke-linecap="round"/>')

    add("cherry-blossom-branch", "Blossom Branch", "flowers",
        '<path d="M 36,196 Q 120,150 208,80" stroke="#78350f" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + "".join(
            petal(62 + i * 34, 178 - i * 22, 19 - (i % 2) * 3, ["#fbcfe8", "#f9a8d4", "#fce7f3"][i % 3], 5, i * 0.4)
            for i in range(5)
        )
        + "".join(circle(80 + i * 30, 190 - i * 26, 3, "#fbbf24") for i in range(4)))

    add("succulent-rosette", "Succulent", "flowers",
        "".join(
            f'<ellipse cx="{120 + math.cos(i * TAU / 8) * 40:.0f}" cy="{124 + math.sin(i * TAU / 8) * 40:.0f}" '
            f'rx="34" ry="20" fill="{"#4ade80" if i % 2 else "#86efac"}" '
            f'transform="rotate({math.degrees(i * TAU / 8) + 90:.0f} {120 + math.cos(i * TAU / 8) * 40:.0f} {124 + math.sin(i * TAU / 8) * 40:.0f})"/>'
            for i in range(8)
        )
        + circle(120, 124, 24, "#a7f3d0")
        + circle(120, 124, 11, "#d9f99d"))

    add("hydrangea-ball", "Hydrangea", "flowers",
        "".join(
            f'<circle cx="{120 + math.cos(i * 2.4) * 56:.0f}" cy="{124 + math.sin(i * 2.4) * 56:.0f}" r="22" fill="#c4b5fd"/>'
            for i in range(9)
        )
        + "".join(
            f'<circle cx="{100 + (i * 19) % 44}" cy="{100 + (i * 31) % 48}" r="6" fill="#ede9fe"/>'
            for i in range(6)
        )
        + leaf_path(120, 196, 46, 17, "#4ade80", 200))

    add("daisy-crown-ring", "Daisy Ring", "flowers",
        "".join(
            petal(120 + math.cos(i * TAU / 8) * 66, 120 + math.sin(i * TAU / 8) * 66, 26, "#ffffff", 5, i * 0.3)
            + circle(120 + math.cos(i * TAU / 8) * 66, 120 + math.sin(i * TAU / 8) * 66, 10, "#fbbf24")
            for i in range(8)
        )
        + circle(120, 120, 22, "#fde68a")
        + circle(120, 120, 12, "#fbbf24"))

    add("eucalyptus-wreath", "Eucalyptus Wreath", "flowers",
        "".join(
            f'<ellipse cx="{120 + math.cos(i * TAU / 12) * 62:.0f}" cy="{120 + math.sin(i * TAU / 12) * 62:.0f}" '
            f'rx="18" ry="12" fill="{"#86efac" if i % 2 else "#4ade80"}" '
            f'transform="rotate({math.degrees(i * TAU / 12):.0f} {120 + math.cos(i * TAU / 12) * 62:.0f} {120 + math.sin(i * TAU / 12) * 62:.0f})"/>'
            for i in range(12)
        )
        + "".join(
            circle(120 + math.cos(i * TAU / 4) * 40, 120 + math.sin(i * TAU / 4) * 40, 9, "#fbcfe8")
            for i in range(4)
        ))

    add("wildflower-bunch", "Wildflower Bunch", "flowers",
        "".join(
            f'<path d="M 120,206 L {78 + i * 21},{96 + (i % 2) * 18}" stroke="#4d7c0f" stroke-width="5" stroke-linecap="round"/>'
            for i in range(4)
        )
        + petal(78, 96, 20, "#fbbf24", 6)
        + petal(99, 108, 17, "#f472b6", 6)
        + petal(141, 114, 18, "#a78bfa", 6)
        + petal(162, 96, 20, "#fb7185", 6)
        + "".join(circle(78 + i * 21, 96 + (i % 2) * 18, 6, "#fef08a") for i in range(4))
        + '<path d="M 92,196 L 120,214 L 148,196" stroke="#dc2626" stroke-width="8" fill="none" stroke-linecap="round"/>')

    add("lotus-bloom", "Lotus", "flowers",
        "".join(
            f'<ellipse cx="120" cy="104" rx="{34 - i * 5}" ry="{56 - i * 6}" '
            f'fill="{["#fbcfe8", "#f9a8d4", "#f472b6"][i % 3]}" transform="rotate({(i - 1) * 26} 120 148)"/>'
            for i in range(3)
        )
        + petal(120, 108, 26, "#fce7f3", 6)
        + circle(120, 124, 14, "#fbbf24")
        + '<path d="M 96,196 Q 120,164 144,196" fill="#4ade80"/>'
        + '<ellipse cx="120" cy="200" rx="52" ry="12" fill="#86efac"/>')

    add("pressed-flower", "Pressed Flower", "flowers",
        '<rect x="66" y="52" width="108" height="140" rx="6" fill="#fef9c9" stroke="#d6d3d1" stroke-width="4"/>'
        + petal(120, 112, 40, "#fbcfe8", 6)
        + circle(120, 112, 15, "#fde68a")
        + '<path d="M 120,150 L 120,182" stroke="#86efac" stroke-width="6" stroke-linecap="round"/>'
        + leaf_path(118, 168, 30, 11, "#a7f3d0", 200)
        + circle(84, 70, 5, "#fbbf24"))


# ==========================================================================
# 10. FESTIVAL & CELEBRATION
# ==========================================================================
def festival() -> None:
    add("firework-burst", "Firework Burst", "festival",
        "".join(
            f'<path d="M 120,120 L {120 + math.cos(i * TAU / 10) * 78:.0f},{120 + math.sin(i * TAU / 10) * 78:.0f}" '
            f'stroke="{["#f472b6", "#fbbf24", "#38bdf8", "#4ade80", "#c084fc"][i % 5]}" stroke-width="7" stroke-linecap="round"/>'
            for i in range(10)
        )
        + "".join(
            circle(120 + math.cos(i * TAU / 10) * 86, 120 + math.sin(i * TAU / 10) * 86, 5, "#fde047")
            for i in range(10)
        )
        + circle(120, 120, 13, "#fef08a"))

    add("confetti-burst", "Confetti Burst", "festival",
        "".join(
            f'<rect x="{64 + (i * 37) % 116}" y="{60 + (i * 53) % 122}" width="10" height="16" rx="3" '
            f'fill="{["#f472b6", "#fbbf24", "#38bdf8", "#4ade80", "#c084fc", "#fb7185"][i % 6]}" '
            f'transform="rotate({i * 43} {69 + (i * 37) % 116} {68 + (i * 53) % 122})"/>'
            for i in range(22)
        )
        + sparkle(120, 124, 34, "#fde047")
        + sparkle(120, 124, 18, "#fef08a"))

    add("party-bunting", "Bunting", "festival",
        '<path d="M 26,74 Q 120,116 214,74" stroke="#78716c" stroke-width="5" fill="none"/>'
        + "".join(
            f'<path d="M {46 + i * 32},86 L {78 + i * 32},86 L {62 + i * 32},128 Z" '
            f'fill="{["#f472b6", "#fbbf24", "#38bdf8", "#4ade80", "#c084fc", "#fb7185"][i % 6]}"/>'
            for i in range(5)
        )
        + circle(196, 74, 9, "#fbbf24")
        + circle(44, 74, 9, "#fb7185"))

    add("balloon-bunch", "Balloon Bunch", "festival",
        "".join(
            f'<path d="M {96 + i * 24},110 L 120,200" stroke="#78716c" stroke-width="3" fill="none"/>'
            for i in range(3)
        )
        + ellipse(96, 82, 28, 36, "#f472b6")
        + ellipse(144, 70, 28, 36, "#38bdf8")
        + ellipse(120, 96, 30, 38, "#fbbf24")
        + circle(88, 72, 8, "#fbcfe8")
        + circle(136, 60, 8, "#bae6fd")
        + '<path d="M 116,134 L 124,134 L 120,144 Z" fill="#e11d48"/>')

    add("sparkler-stick", "Sparkler", "festival",
        rrect(112, 122, 16, 82, 7, "#a16207")
        + "".join(
            f'<path d="M 120,122 L {120 + math.cos(i * 0.5) * 52:.0f},{112 - abs(math.sin(i * 0.5)) * 44:.0f}" '
            f'stroke="{["#fde047", "#fbbf24", "#fef08a"][i % 3]}" stroke-width="5" stroke-linecap="round"/>'
            for i in range(-8, 9)
        )
        + circle(120, 116, 11, "#fffbeb")
        + sparkle(56, 70, 15, "#fde047")
        + sparkle(186, 62, 12, "#fbbf24"))

    add("ribbon-bow-big", "Big Ribbon", "festival",
        '<path d="M 120,140 L 34,88 Q 20,120 34,152 Z" fill="#ec4899"/>'
        '<path d="M 120,140 L 206,88 Q 220,120 206,152 Z" fill="#ec4899"/>'
        '<path d="M 120,140 L 44,164 Q 44,196 78,190 Z" fill="#db2777"/>'
        '<path d="M 120,140 L 196,164 Q 196,196 162,190 Z" fill="#db2777"/>'
        + circle(120, 140, 20, "#f472b6")
        + sparkle(196, 66, 16, "#fde047")
        + sparkle(44, 62, 13, "#fbcfe8"))

    add("gift-box-tied", "Gift Box", "festival",
        rrect(52, 104, 136, 96, 10, "#dc2626")
        + rrect(44, 84, 152, 26, 6, "#ef4444")
        + '<rect x="106" y="84" width="28" height="116" fill="#fbbf24"/>'
        + '<path d="M 120,84 Q 84,54 64,72 Q 62,90 106,84" fill="#fcd34d"/>'
        + '<path d="M 120,84 Q 156,54 176,72 Q 178,90 134,84" fill="#fcd34d"/>'
        + circle(120, 120, 9, "#fef3c7"))

    add("party-streams", "Streamers", "festival",
        "".join(
            f'<path d="M {64 + i * 32},56 Q {50 + i * 34},110 {70 + i * 32},166 Q {88 + i * 30},206 {60 + i * 32},216" '
            f'stroke="{["#f472b6", "#fbbf24", "#38bdf8", "#4ade80"][i % 4]}" stroke-width="11" fill="none" stroke-linecap="round"/>'
            for i in range(4)
        )
        + circle(196, 60, 12, "#fef08a"))

    add("party-hat-cone", "Party Hat", "festival",
        '<path d="M 120,52 L 172,178 L 68,178 Z" fill="#a855f7"/>'
        + "".join(
            f'<path d="M {96 + i * 8},{96 + i * 22} L {144 - i * 8},{96 + i * 22} L {150 - i * 8},{110 + i * 22} L {90 + i * 8},{110 + i * 22} Z" fill="#fde047"/>'
            for i in range(3)
        )
        + ellipse(120, 180, 54, 14, "#c084fc")
        + circle(120, 48, 15, "#fde047")
        + circle(120, 48, 8, "#fef08a"))

    add("trophy-star", "Gold Trophy", "festival",
        '<path d="M 84,150 L 84,90 Q 84,60 120,60 Q 156,60 156,90 L 156,150 Z" fill="#fbbf24" stroke="#d97706" stroke-width="5"/>'
        + '<path d="M 84,84 L 58,84 Q 58,118 90,124" stroke="#f59e0b" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + '<path d="M 156,84 L 182,84 Q 182,118 150,124" stroke="#f59e0b" stroke-width="9" fill="none" stroke-linecap="round"/>'
        + rrect(104, 150, 32, 30, 5, "#d97706")
        + rrect(76, 180, 88, 22, 6, "#b45309")
        + star(120, 104, 26, "#fef08a")
        + sparkle(206, 66, 14, "#fde047"))


# ==========================================================================
# Writing it out
# ==========================================================================
SECTIONS = (nature, ocean, coffee, travel, retro_tech, space, crystal, games, flowers, festival)

# Anything that would put lettering on a sticker. The set refuses to write a file
# that matches, so a sticker can never ship text the guest did not choose.
TEXT_PATTERNS = (re.compile(r"<text\b", re.I), re.compile(r"font-family", re.I))


def assert_no_text(slug: str, markup: str) -> None:
    for pattern in TEXT_PATTERNS:
        if pattern.search(markup):
            raise SystemExit(f"sticker '{slug}' contains text ({pattern.pattern})")


def main() -> int:
    if not os.path.isdir(STICKERS_DIR):
        print(f"sticker directory not found: {STICKERS_DIR}", file=sys.stderr)
        return 1

    for section in SECTIONS:
        section()

    seen: set = set()
    for slug, name, category, markup in STICKERS:
        if slug in seen:
            raise SystemExit(f"duplicate sticker slug: {slug}")
        seen.add(slug)
        assert_no_text(slug, markup)
        if f'viewBox="0 0 {SIZE} {SIZE}"' not in markup:
            raise SystemExit(f"sticker '{slug}' is not on the shared {SIZE}px canvas")
        with open(os.path.join(STICKERS_DIR, f"{slug}.svg"), "w", encoding="utf-8") as handle:
            handle.write(markup)

    print(f"Wrote {len(STICKERS)} stickers to {STICKERS_DIR}")
    by_group: dict = {}
    for slug, name, category, _ in STICKERS:
        by_group.setdefault(category, []).append(slug)
    for category in sorted(by_group):
        print(f"  {category:<12} {len(by_group[category]):>3}")

    # Register the new stickers in the catalogue, leaving the existing ones alone.
    with open(CATALOG, "r", encoding="utf-8") as handle:
        catalog = json.load(handle)
    existing = {item["id"] for item in catalog.get("stickers", [])}
    for slug, name, category, _ in STICKERS:
        if f"sticker-{slug}" in existing:
            continue
        catalog.setdefault("stickers", []).append(
            {"id": f"sticker-{slug}", "name": name, "assetUrl": f"/stickers/{slug}.svg", "category": category}
        )
    with open(CATALOG, "w", encoding="utf-8") as handle:
        json.dump(catalog, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"Catalogue now lists {len(catalog['stickers'])} stickers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
















