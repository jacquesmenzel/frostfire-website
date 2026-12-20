#!/usr/bin/env python3
"""Set every sitemap.xml <lastmod> to the real last-modified date of its HTML file.

The date is the file's last git commit (git log -1 --format=%cI). A file with
uncommitted changes gets today's date, since it changes when that work is
committed. Run after any publish or bulk edit (normalize-urls.py runs it too);
it is idempotent:

    python3 scripts/sitemap-lastmod.py
"""

from __future__ import annotations

import datetime as dt
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1]
SITEMAP = ROOT / "sitemap.xml"
SITE = "https://frostfirehvacr.com"
URL_RE = re.compile(r"(<url>\s*<loc>)([^<]+)(</loc>\s*<lastmod>)([^<]*)(</lastmod>)")


def loc_to_file(loc: str) -> pathlib.Path | None:
    path = loc[len(SITE):] if loc.startswith(SITE) else loc
    path = path.split("#")[0].split("?")[0] or "/"
    if path.endswith("/"):
        cands = [path + "index.html"]
    elif path.endswith(".html"):
        cands = [path]
    else:
        cands = [path + ".html", path + "/index.html"]
    for c in cands:
        p = ROOT / c.lstrip("/")
        if p.is_file():
            return p
    return None


def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, check=True).stdout


def main() -> None:
    today = dt.date.today().isoformat()
    dirty = {line[3:].strip().strip('"') for line in git("status", "--porcelain", "--untracked-files=all").splitlines() if line.strip()}
    xml = SITEMAP.read_text(encoding="utf-8")
    changed, missing = 0, []

    def fix(m: re.Match) -> str:
        nonlocal changed
        f = loc_to_file(m.group(2))
        if f is None:
            missing.append(m.group(2))
            return m.group(0)
        rel = f.relative_to(ROOT).as_posix()
        if rel in dirty:
            date = today
        else:
            iso = git("log", "-1", "--format=%cI", "--", rel).strip()
            date = iso[:10] if iso else today
        if date != m.group(4):
            changed += 1
        return m.group(1) + m.group(2) + m.group(3) + date + m.group(5)

    new = URL_RE.sub(fix, xml)
    if new != xml:
        SITEMAP.write_text(new, encoding="utf-8")
    print(f"sitemap lastmod: {changed} updated")
    for loc in missing:
        print(f"  no file for {loc} (lastmod left as is)")


if __name__ == "__main__":
    main()
