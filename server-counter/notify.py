"""One local hourly flush; nothing sent for empty hours. No API polling."""
import datetime
import json
import os
import re
import time
import urllib.request

from app import db

def report(conn, now, send):
    hour=int(now)//3600*3600
    with conn:
        conn.execute("DELETE FROM hourly WHERE hour < ?",(hour-48*3600,))
    rows=conn.execute("SELECT hour,opens FROM hourly WHERE hour < ? AND attempted=0 ORDER BY hour",(hour,)).fetchall()
    for start,n in rows:
        # Mark before POST. An ambiguous delivery never creates a duplicate.
        with conn:
            claimed=conn.execute("UPDATE hourly SET attempted=1 WHERE hour=? AND attempted=0",(start,)).rowcount
        if claimed:
            iso=datetime.datetime.fromtimestamp(start,datetime.timezone.utc).isoformat()
            send("PORTFOLIO_LOADS v1 "+json.dumps({"hour_utc":iso,"loads":n},separators=(",",":")))

def github_sender():
    repo=os.environ.get("PORTFOLIO_RELAY_REPO","")
    number=os.environ.get("PORTFOLIO_RELAY_PR","")
    token=os.environ.get("PORTFOLIO_RELAY_TOKEN","")
    if not re.fullmatch(r"[A-Za-z0-9-]+/portfolio-visit-relay",repo,re.I) or not re.fullmatch(r"[1-9][0-9]{0,8}",number) or not token:
        raise ValueError("private GitHub relay is not configured")
    headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
             "X-GitHub-Api-Version":"2026-03-10","User-Agent":"portfolio-hourly-counter","Content-Type":"application/json"}
    api="https://api.github.com/repos/"+repo
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None
    get=urllib.request.build_opener(NoRedirect()).open
    def send(body):
        with get(urllib.request.Request(api,headers=headers),timeout=10) as res:
            meta=json.load(res)
        if meta.get("private") is not True or meta.get("full_name","").lower()!=repo.lower():
            raise ValueError("refusing a non-private relay")
        with get(urllib.request.Request(api+"/issues/"+number+"/comments",data=json.dumps({"body":body}).encode(),
                                        headers=headers,method="POST"),timeout=10) as res:
            if res.status != 201: raise ValueError("GitHub did not accept the alert")
    return send

if __name__=="__main__":
    with db(os.environ.get("PORTFOLIO_COUNTER_DB")) as conn:
        report(conn,time.time(),github_sender())
