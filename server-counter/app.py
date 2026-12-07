"""Host the portfolio with an hourly HTML counter; no client analytics."""
import mimetypes
import os
import re
import sqlite3
import time
from pathlib import Path
from urllib.parse import parse_qs

ROOT = Path(os.environ.get("PORTFOLIO_ROOT", Path(__file__).resolve().parents[1])).resolve()
PAGES = {"/": "index.html", "/index.html": "index.html", "/mercuryo.html": "mercuryo.html",
         "/delivery-dashboard.html": "delivery-dashboard.html", "/gazprom-pay.html": "gazprom-pay.html",
         "/sber-id-business.html": "sber-id-business.html", "/privacy.html": "privacy.html"}
ASSET = re.compile(r"^/img/(?:[A-Za-z0-9._-]+/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:png|jpe?g|svg|gif|webp|avif|ico)$", re.I)
BOT = re.compile(r"bot\b|crawler|spider|headless|preview|curl\b|wget\b", re.I)

def db(path):
    if not path:
        raise ValueError("PORTFOLIO_COUNTER_DB is required")
    # Keep mutable data out of static roots and make fresh files owner-only.
    path = Path(path).resolve()
    if path == ROOT or ROOT in path.parents:
        raise ValueError("counter database must be outside the web root")
    path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    conn = sqlite3.connect(path,timeout=3)
    conn.execute("CREATE TABLE IF NOT EXISTS hourly (hour INTEGER PRIMARY KEY, opens INTEGER NOT NULL, attempted INTEGER NOT NULL DEFAULT 0)")
    return conn

def record(now):
    hour = int(now) // 3600 * 3600
    with db(os.environ.get("PORTFOLIO_COUNTER_DB")) as conn:
        conn.execute("INSERT INTO hourly(hour,opens) VALUES(?,1) ON CONFLICT(hour) DO UPDATE SET opens=opens+1",(hour,))

def countable(e):
    if e.get("REQUEST_METHOD") != "GET" or e.get("PORTFOLIO_PREVIEW"):
        return False
    if e.get("HTTP_SEC_GPC") == "1" or e.get("HTTP_DNT") == "1":
        return False
    if "analytics" in parse_qs(e.get("QUERY_STRING","")) and "off" in parse_qs(e.get("QUERY_STRING","")).get("analytics",[]):
        return False
    if any("prefetch" in e.get(k,"").lower() or "prerender" in e.get(k,"").lower() for k in ("HTTP_SEC_PURPOSE","HTTP_PURPOSE")):
        return False
    if e.get("HTTP_SEC_FETCH_DEST","document") != "document":
        return False
    return not BOT.search(e.get("HTTP_USER_AGENT",""))

def application(e, respond):
    method=e.get("REQUEST_METHOD")
    if method not in ("GET","HEAD"):
        respond("405 Method Not Allowed",[("Allow","GET, HEAD")]);return [b""]
    path=e.get("PATH_INFO","/")
    preview=path.startswith("/owner-preview/")
    if preview:
        path=path[len("/owner-preview"):]
    file=PAGES.get(path)
    if not file and (path in ("/style.css","/favicon.svg") or ASSET.fullmatch(path)):
        file=path.lstrip("/")
    if not file:
        respond("404 Not Found",[("Content-Type","text/plain")]);return [b"Not found"]
    target=(ROOT/file).resolve()
    if ROOT not in target.parents or not target.is_file():
        respond("404 Not Found",[("Content-Type","text/plain")]);return [b"Not found"]
    content=target.read_bytes()
    if path in PAGES and path!="/privacy.html" and not preview and countable(e):
        try:
            now=time.time();record(now)
        except (ValueError,OSError,sqlite3.Error):
            # An unavailable counter must never take down the portfolio.
            pass
    mime=mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    headers=[("Content-Type",mime+("; charset=utf-8" if mime.startswith("text/") else "")),
             ("X-Content-Type-Options","nosniff"),("Content-Length",str(len(content)))]
    headers.append(("Cache-Control","no-store" if path in PAGES else "public, max-age=3600"))
    respond("200 OK",headers)
    return [b"" if method=="HEAD" else content]
