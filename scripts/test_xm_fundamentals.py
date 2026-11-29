import unittest

from unittest.mock import patch
from xm_fundamentals import collect, NEWS, reports, surprise, published


class FundamentalInputs(unittest.TestCase):
    def test_compare_matching_units(self):
        self.assertEqual(surprise("165 K","55 K"),"+110 K")
        self.assertEqual(surprise("2.5%","2.7%"),"-0.2 percentage points")
        self.assertEqual(surprise("2.5%",""),"")
        self.assertEqual(surprise("10 K","1 M"),"")

    def test_unpublished_forecast_is_not_a_result(self):
        row='<tr><td id="nextValueDate" data-date="1800000000000" data-time-unknown="0"></td><td class="event-table__forecast">5%</td></tr>'
        data=list(reports(row,"rate","url"))
        self.assertEqual(data[0][3]["values"]["actual"],"")
        self.assertEqual(data[0][3]["values"]["surprise"],"")
        self.assertFalse(list(reports(row.replace('unknown="0"','unknown="1"'),"rate","url")))

    def test_publication_time_and_source(self):
        rss="<rss><channel><item><title>Gold rises</title><pubDate>Wed, 25 Nov 2026 20:02:13 GMT</pubDate><link>https://www.fxstreet.com/news/story</link></item></channel></rss>"
        row=list(published(rss,"FXStreet"))[0]
        self.assertEqual(row[0]%60,13)
        self.assertFalse(list(published(rss.replace("www.fxstreet.com","other.example"),"FXStreet")))


    @patch("xm_fundamentals.time.sleep")
    def test_transient_failure_then_quiet_feed(self, sleep):
        attempts=[]
        def fetch(url):
            if url!=NEWS: raise OSError("unavailable")
            attempts.append(url)
            if len(attempts)==1: raise TimeoutError()
            return "<rss><channel><item><title>Regional equities</title><link>https://www.fxstreet.com/news/test</link><pubDate>Sun, 29 Nov 2026 13:00:00 GMT</pubDate></item></channel></rss>"
        _,failures=collect(fetch,1795960000,{})
        self.assertEqual(len(attempts),2)
        self.assertNotIn("FXStreet: headlines",failures)
        sleep.assert_called_once_with(1)

if __name__=="__main__":
    unittest.main()
