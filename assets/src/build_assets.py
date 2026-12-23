"""Build the neon profile banner and the floating 3D avatar.

    python3 assets/src/build_assets.py

Inputs (in this folder): Orbitron.ttf (SIL Open Font License, see OFL-Orbitron.txt)
and technologist.png (Microsoft Fluent Emoji, MIT licence).
Outputs: assets/banner.svg and assets/avatar.svg
"""
import base64
import io
import random
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = Path(__file__).resolve().parent
OUT = HERE.parent

NAME = "HUSSAM ISHTIAQ"
ROLE = "FULL-STACK DEVELOPER"
TAGS = "REACT  •  NEXT.JS  •  NESTJS  •  .NET  •  POS & DESKTOP APPS"


def font_data_uri(weight: int, text: str) -> str:
    """Static instance of the variable font at one weight, cut down to the glyphs we draw."""
    font = instancer.instantiateVariableFont(TTFont(HERE / "Orbitron.ttf"), {"wght": weight})
    opts = subset.Options()
    opts.drop_tables += ["DSIG"]
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    buf = io.BytesIO()
    font.save(buf)
    return "data:font/ttf;base64," + base64.b64encode(buf.getvalue()).decode()


def stars(n: int, w: int, h: int, seed: int) -> str:
    rnd = random.Random(seed)
    out = []
    for i in range(n):
        x, y, r = rnd.uniform(0, w), rnd.uniform(0, h * 0.62), rnd.choice([0.8, 1.1, 1.5, 2.0])
        dur, delay = rnd.uniform(1.8, 4.5), rnd.uniform(0, 4)
        out.append(
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#fff" class="tw" '
            f'style="animation-duration:{dur:.2f}s;animation-delay:-{delay:.2f}s"/>'
        )
    return "\n    ".join(out)


def grid(w: int, h: int, horizon: int) -> str:
    """Synthwave floor: perspective verticals plus horizontals that scroll towards the viewer."""
    cx = w / 2
    lines = []
    for i in range(-16, 17):
        x_far = cx + i * 22
        x_near = cx + i * 150
        lines.append(f'<line x1="{x_far:.1f}" y1="{horizon}" x2="{x_near:.1f}" y2="{h}"/>')
    rows = []
    for k in range(1, 9):
        y = horizon + (h - horizon) * (k / 8) ** 1.9
        rows.append(f'<line x1="0" y1="{y:.1f}" x2="{w}" y2="{y:.1f}"/>')
    return "\n      ".join(lines), "\n        ".join(rows)


def banner() -> str:
    W, H, HZ = 1280, 320, 232
    title = font_data_uri(900, NAME)
    sub = font_data_uri(600, ROLE + TAGS)
    verticals, rows = grid(W, H, HZ)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="t d">
  <title id="t">{NAME.title()}, {ROLE.title()}</title>
  <desc id="d">Neon synthwave banner: {NAME.title()}, {ROLE.lower()}. {TAGS.replace("  •  ", ", ").replace("&", "and").lower()}.</desc>
  <defs>
    <style>
      @font-face {{ font-family: "OrbH"; src: url({title}) format("truetype"); }}
      @font-face {{ font-family: "OrbS"; src: url({sub}) format("truetype"); }}
      .name {{ font-family: "OrbH", "Arial Black", sans-serif; font-size: 70px; letter-spacing: 6px; }}
      .role {{ font-family: "OrbS", Arial, sans-serif; font-size: 23px; letter-spacing: 11px; }}
      .tags {{ font-family: "OrbS", Arial, sans-serif; font-size: 14px; letter-spacing: 3.5px; }}
      .tw {{ animation: tw 3s ease-in-out infinite; }}
      @keyframes tw {{ 0%,100% {{ opacity: .15 }} 50% {{ opacity: 1 }} }}
      .flicker {{ animation: flicker 6s linear infinite; }}
      @keyframes flicker {{ 0%,18%,22%,62%,64%,100% {{ opacity: 1 }} 20%,63% {{ opacity: .55 }} }}
      .rows {{ animation: roll 1.6s linear infinite; }}
      @keyframes roll {{ from {{ transform: translateY(0) }} to {{ transform: translateY(11px) }} }}
      .bolt {{ stroke-dasharray: 140; animation: zap 2.4s linear infinite; }}
      @keyframes zap {{ 0% {{ stroke-dashoffset: 140; opacity: 0 }} 8% {{ opacity: 1 }} 30% {{ stroke-dashoffset: 0; opacity: 1 }} 45%,100% {{ stroke-dashoffset: 0; opacity: 0 }} }}
      .bob {{ animation: bob 5s ease-in-out infinite; }}
      .bob2 {{ animation: bob 7s ease-in-out infinite reverse; }}
      @keyframes bob {{ 0%,100% {{ transform: translateY(0) }} 50% {{ transform: translateY(-8px) }} }}
      .pulse {{ animation: pulse 3.5s ease-in-out infinite; }}
      @keyframes pulse {{ 0%,100% {{ opacity: .55 }} 50% {{ opacity: 1 }} }}
    </style>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a0322"/>
      <stop offset=".55" stop-color="#2a0b5e"/>
      <stop offset="1" stop-color="#53106f"/>
    </linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b0636"/>
      <stop offset="1" stop-color="#05010f"/>
    </linearGradient>
    <linearGradient id="nameFill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset=".5" stop-color="#ffe6ff"/>
      <stop offset="1" stop-color="#d9fbff"/>
    </linearGradient>
    <radialGradient id="planetA" cx=".35" cy=".3" r=".75">
      <stop offset="0" stop-color="#9ffcff"/>
      <stop offset=".45" stop-color="#4f7dff"/>
      <stop offset="1" stop-color="#3a0a7a"/>
    </radialGradient>
    <radialGradient id="planetB" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#ffd0ff"/>
      <stop offset=".5" stop-color="#d62ce0"/>
      <stop offset="1" stop-color="#3b0752"/>
    </radialGradient>
    <radialGradient id="haze" cx=".5" cy="1" r=".7">
      <stop offset="0" stop-color="#ff2fd6" stop-opacity=".55"/>
      <stop offset="1" stop-color="#ff2fd6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fadeL" x1="0" x2="1"><stop offset="0" stop-color="#00e5ff" stop-opacity="0"/><stop offset=".5" stop-color="#00e5ff"/><stop offset="1" stop-color="#00e5ff" stop-opacity="0"/></linearGradient>
    <filter id="glowPink" x="-20%" y="-60%" width="140%" height="220%">
      <feGaussianBlur stdDeviation="7" result="b1"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="b2"/>
      <feFlood flood-color="#ff2fd6"/><feComposite in2="b1" operator="in" result="pink"/>
      <feMerge><feMergeNode in="pink"/><feMergeNode in="pink"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="glowCyan" x="-20%" y="-80%" width="140%" height="260%">
      <feGaussianBlur stdDeviation="4" result="b"/>
      <feFlood flood-color="#00e5ff"/><feComposite in2="b" operator="in" result="c"/>
      <feMerge><feMergeNode in="c"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>
    <clipPath id="floorClip"><rect x="0" y="{HZ}" width="{W}" height="{H - HZ}"/></clipPath>
  </defs>

  <rect width="{W}" height="{H}" rx="18" fill="url(#sky)"/>
  <g>
    {stars(70, W, H, 7)}
  </g>

  <!-- planets -->
  <g class="bob">
    <circle cx="170" cy="120" r="52" fill="url(#planetA)"/>
    <ellipse cx="170" cy="124" rx="86" ry="17" fill="none" stroke="#00e5ff" stroke-width="3" opacity=".85" filter="url(#glowCyan)" transform="rotate(-14 170 124)"/>
  </g>
  <g class="bob2">
    <circle cx="1110" cy="92" r="34" fill="url(#planetB)"/>
    <circle cx="1110" cy="92" r="46" fill="none" stroke="#ff2fd6" stroke-width="2" opacity=".6" filter="url(#glowPink)" class="pulse"/>
  </g>

  <!-- electric bolts -->
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <polyline class="bolt" points="300,40 318,78 304,80 326,124" stroke="#00e5ff" stroke-width="3" filter="url(#glowCyan)"/>
    <polyline class="bolt" style="animation-delay:-1.2s" points="985,150 1003,186 990,188 1010,226" stroke="#ff2fd6" stroke-width="3" filter="url(#glowPink)"/>
    <polyline class="bolt" style="animation-delay:-.6s" points="1196,170 1210,196 1200,198 1216,228" stroke="#00e5ff" stroke-width="2.5" filter="url(#glowCyan)"/>
  </g>

  <!-- synthwave floor -->
  <rect x="0" y="{HZ}" width="{W}" height="{H - HZ}" fill="url(#floor)"/>
  <ellipse cx="{W / 2}" cy="{HZ}" rx="620" ry="70" fill="url(#haze)"/>
  <g clip-path="url(#floorClip)" stroke="#ff2fd6" stroke-width="1.4" opacity=".75">
      {verticals}
      <g class="rows">
        {rows}
      </g>
  </g>
  <line x1="0" y1="{HZ}" x2="{W}" y2="{HZ}" stroke="#ff7af0" stroke-width="2.5" filter="url(#glowPink)"/>

  <!-- text -->
  <g text-anchor="middle">
    <text x="{W / 2}" y="112" class="name flicker" fill="url(#nameFill)" filter="url(#glowPink)">{NAME}</text>
    <text x="{W / 2}" y="160" class="role" fill="#7ff6ff" filter="url(#glowCyan)">{ROLE}</text>
    <rect x="{W / 2 - 300}" y="178" width="600" height="2" fill="url(#fadeL)" class="pulse"/>
    <text x="{W / 2}" y="207" class="tags" fill="#f3d9ff" opacity=".92">{TAGS.replace("&", "&amp;")}</text>
  </g>
</svg>
'''


def avatar() -> str:
    png = base64.b64encode((HERE / "technologist.png").read_bytes()).decode()
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="260" height="300" viewBox="0 0 260 300" role="img" aria-labelledby="at">
  <title id="at">3D developer character working on a laptop</title>
  <defs>
    <style>
      .float {{ animation: float 4s ease-in-out infinite; }}
      @keyframes float {{ 0%,100% {{ transform: translateY(0) }} 50% {{ transform: translateY(-14px) }} }}
      .shadow {{ animation: shadow 4s ease-in-out infinite; transform-origin: 130px 284px; }}
      @keyframes shadow {{ 0%,100% {{ transform: scale(1); opacity: .55 }} 50% {{ transform: scale(.78); opacity: .3 }} }}
      .ring {{ animation: spin 9s linear infinite; transform-origin: 130px 138px; }}
      @keyframes spin {{ to {{ transform: rotate(360deg) }} }}
      .spark {{ animation: spark 2.2s ease-in-out infinite; }}
      @keyframes spark {{ 0%,100% {{ opacity: 0; transform: scale(.6) }} 50% {{ opacity: 1; transform: scale(1) }} }}
    </style>
    <radialGradient id="aura" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ff2fd6" stop-opacity=".45"/>
      <stop offset=".6" stop-color="#7b2bff" stop-opacity=".18"/>
      <stop offset="1" stop-color="#00e5ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ringG" x1="0" x2="1"><stop offset="0" stop-color="#00e5ff"/><stop offset="1" stop-color="#ff2fd6"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="6"/></filter>
  </defs>
  <ellipse class="shadow" cx="130" cy="284" rx="70" ry="9" fill="#7b2bff" filter="url(#blur)"/>
  <g class="float">
    <circle cx="130" cy="138" r="118" fill="url(#aura)"/>
    <g class="ring"><circle cx="130" cy="138" r="112" fill="none" stroke="url(#ringG)" stroke-width="2.5" stroke-dasharray="40 22" opacity=".8"/></g>
    <image x="18" y="26" width="224" height="224" href="data:image/png;base64,{png}"/>
    <g fill="#7ff6ff">
      <path class="spark" style="transform-origin:34px 52px" d="M34 40 l3 9 9 3 -9 3 -3 9 -3 -9 -9 -3 9 -3z"/>
      <path class="spark" style="transform-origin:226px 76px;animation-delay:-1.1s;fill:#ff7af0" d="M226 66 l2.5 7.5 7.5 2.5 -7.5 2.5 -2.5 7.5 -2.5 -7.5 -7.5 -2.5 7.5 -2.5z"/>
      <path class="spark" style="transform-origin:214px 214px;animation-delay:-.5s" d="M214 206 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z"/>
    </g>
  </g>
</svg>
'''


if __name__ == "__main__":
    (OUT / "banner.svg").write_text(banner(), encoding="utf-8")
    (OUT / "avatar.svg").write_text(avatar(), encoding="utf-8")
    for f in ("banner.svg", "avatar.svg"):
        print(f, (OUT / f).stat().st_size, "bytes")
