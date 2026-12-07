import os,tempfile,unittest,time
from pathlib import Path
from unittest.mock import patch
import app,notify

class CounterTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.web=Path(self.tmp.name)/"public"
        self.web.mkdir()
        (self.web/"index.html").write_text("<p>Test</p>")
        (self.web/"style.css").write_text("body {}")
        (self.web/"privacy.html").write_text("<p>Privacy</p>")
        self.db=str(Path(self.tmp.name)/"private"/"hours.db")
        self.addCleanup(self.tmp.cleanup)
        for p in (patch.object(app,"ROOT",self.web),patch.dict(os.environ,{"PORTFOLIO_COUNTER_DB":self.db}),patch.object(app.time,"time",return_value=3650)):
            p.start();self.addCleanup(p.stop)
    def get(self,path="/",**extra):
        status=[]
        response=app.application({"PATH_INFO":path,"REQUEST_METHOD":"GET",**extra},lambda s,h:status.append((s,h)))
        return status[0],response
    def hours(self):
        with app.db(self.db) as c:
            return c.execute("SELECT hour,opens FROM hourly").fetchall()
    def test_counts_only_real_html_get_and_never_uses_ip(self):
        response,_=self.get(REMOTE_ADDR="192.0.2.1",HTTP_REFERER="https://example.net/private",HTTP_USER_AGENT="Firefox")
        self.assertIn(("Cache-Control","no-store"),response[1])
        self.get("/index.html")
        for p,x in [("/missing",{}),("/style.css",{}),("/privacy.html",{}),("/owner-preview/",{}),("/",{"REQUEST_METHOD":"HEAD"}),("/",{"HTTP_USER_AGENT":"ExampleBot"}),("/",{"HTTP_SEC_PURPOSE":"prefetch"}),("/",{"HTTP_SEC_GPC":"1"}),("/",{"QUERY_STRING":"analytics=off"})]:
            self.get(p,**x)
        self.assertEqual(self.hours(),[(3600,2)])
        self.assertNotIn(b"192.0.2.1",Path(self.db).read_bytes())
        self.assertNotIn(b"/private",Path(self.db).read_bytes())
    def test_only_one_completed_hour_and_no_empty_alerts(self):
        self.get()
        msg=[]
        with app.db(self.db) as c:
            notify.report(c,3660,msg.append)
            self.assertEqual(msg,[])
            notify.report(c,7300,msg.append)
            notify.report(c,7400,msg.append)
            self.assertEqual(len(msg),1)
            self.assertIn('"loads":1',msg[0])
    def test_counter_failure_leaves_page_online(self):
        with patch.object(app,"record",side_effect=OSError):
            self.assertEqual(self.get()[0][0],"200 OK")
