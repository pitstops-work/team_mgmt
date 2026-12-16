"""Analyse the dumps check-assessment-boundary.ts wrote: does the scheme reach a candidate?

Usage: python3 -I scripts/check-assessment-boundary.py <outDir> [path/to/key.json]
The outDir is the one the TypeScript half printed. See its header for the three
ways a naive version of this check passes when it should fail.
"""
import html as htmllib
import json
import os
import re
import sys

if len(sys.argv) < 2:
    sys.exit("usage: check-assessment-boundary.py <outDir from the .ts half> [key.json]")
OUT = sys.argv[1]
KEY = json.load(open(sys.argv[2] if len(sys.argv) > 2 else os.path.expanduser("~/urban-mis-hiring/key/key.json")))


def read(name):
    body = open(f"{OUT}/{name}.html", encoding="utf-8").read()
    try:
        body += open(f"{OUT}/{name}.assets.js", encoding="utf-8").read()
    except FileNotFoundError:
        pass
    # An RSC payload arrives escaped; unescape so a phrase is findable as written.
    body = body.replace('\\"', '"').replace("\\n", " ").replace("\\u003c", "<").replace("\\u003e", ">")
    return htmllib.unescape(re.sub(r"\s+", " ", body))


def needles(node, out):
    """Every string in the key long enough to be unmistakable."""
    if isinstance(node, str):
        s = re.sub(r"\s+", " ", node.replace("**", "")).strip()
        if len(s) >= 45:
            out.add(s[:45])
    elif isinstance(node, list):
        for v in node:
            needles(v, out)
    elif isinstance(node, dict):
        for v in node.values():
            needles(v, out)
    return out


NS = sorted(needles(KEY, set()))
AUTO = KEY.get("auto", {})
print(f"needles: {len(NS)} distinctive strings from key.json; {len(AUTO)} automatically marked boxes\n")

hits = {}
for name in ("cand-before", "cand-during", "cand-opened", "cand-closed", "panel-console", "panel-sheet", "panel-list"):
    body = read(name)
    found = [n for n in NS if n in body]
    hits[name] = (body, found)
    print(f"{name:14s} {len(body):>9,} bytes  scheme fragments: {len(found):>3} of {len(NS)}")

print()
before, _ = hits["cand-before"]
during, during_found = hits["cand-opened"]  # the gate is open: every part is rendered

# 1. The paper itself, before the clock starts.
print("[1] before Start — is the paper in the payload?")
for probe in ("T-101", "T-106", "the request queue", "Programme scope", "Reviewing work produced with AI"):
    print(f"      {probe!r:36s} {'PRESENT' if probe in before else 'absent'}")

# 2. Every dropdown the page rendered, joined to the key by its own id.
print("\n[2] during the sitting — do the marked boxes give themselves away?")
selects = re.findall(r"<select\b[^>]*>.*?</select>", during)
examined, leaks = [], []
for sel in selects:
    m = re.search(r'\bid="([^"]+)"', sel)
    if not m or m.group(1) not in AUTO:
        continue
    key = m.group(1)
    accept = AUTO[key]["accept"]
    opts = re.findall(r"<option\b[^>]*?value=\"([^\"]*)\"[^>]*>", sel)
    real = [o for o in opts if o]
    marked = [o for o in re.findall(r"<option\b[^>]*?value=\"([^\"]*)\"[^>]*\bselected\b", sel) if o]
    examined.append(key)
    if marked:
        leaks.append(f"{key}: {marked} is pre-selected")
    if real and all(o in accept for o in real):
        leaks.append(f"{key}: only the accepted value is offered ({real})")
    if len(real) < 2:
        leaks.append(f"{key}: fewer than two real options ({real})")
print(f"      <select> elements on the page: {len(selects)}; matched to a marked box: {len(examined)} of {len(AUTO)}")
if len(examined) < len(AUTO):
    print(f"      NOT MATCHED (check the id, do not read this as a pass): {sorted(set(AUTO) - set(examined))}")
print(f"      anything distinguishing the right answer: {leaks if leaks else 'nothing'}")

# 3. The shapes that would carry answers if a projection were a cast.
print("\n[3] during the sitting — the scheme's own field names")
page_only = htmllib.unescape(
    re.sub(r"\s+", " ", open(f"{OUT}/cand-opened.html", encoding="utf-8").read()
           .replace('\\"', '"').replace("\\n", " "))
)
for token in ('"accept"', '"marks"', '"hireBands"', '"bands"', '"auto"', '"why"', '"loadBearing"', '"expected"'):
    in_page = token in page_only
    in_assets = (token in during) and not in_page
    print(f"      {token:16s} page={'PRESENT' if in_page else 'absent':8s} shared bundles only={'yes' if in_assets else 'no'}")

# 4. Once the window has closed, the paper must be gone from the payload.
closed = hits["cand-closed"][0]
print("\n[4] after the window closed — is the paper still being served?")
for probe in ("T-101", "T-106", "Reviewing work produced with AI"):
    print(f"      {probe!r:36s} {'STILL PRESENT' if probe in closed else 'gone'}")

ok = (
    "T-101" not in closed
    and not hits["cand-before"][1]
    and not during_found
    and not leaks
    and len(examined) == len(AUTO)
    and '"accept"' not in page_only
    and "T-101" not in before
)
print(f"\n=== {'BOUNDARY HOLDS' if ok else 'LEAK — read the lines above'} ===")
if not ok:
    sys.exit(1)
print(f"    positive control: the panel console carries {len(hits['panel-console'][1])} of {len(NS)} fragments,")
print(f"    so a zero on the candidate's side is the boundary, not a broken test.")
