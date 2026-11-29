"""Public source adapters for reported releases and publication-time headlines."""
from decimal import Decimal
from email.utils import parsedate_to_datetime
from html import unescape
import re
import time
from urllib.parse import urlparse
from xml.etree import ElementTree

FED = "https://www.federalreserve.gov/feeds/press_all.xml"
NEWS = "https://www.fxstreet.com/rss/news"
MQ = "https://www.mql5.com/en/economic-calendar/united-states/"
INDICATORS = {"nonfarm-payrolls":"Nonfarm payrolls", "consumer-price-index-mm":"Consumer prices (month over month)",
              "producer-price-index-mm":"Producer prices (month over month)", "fed-interest-rate-decision":"Fed policy rate"}

def plain(value):
    return " ".join(unescape(re.sub("<[^>]*>", "", value)).split())

def surprise(actual, forecast):
    pattern=r"([+-]?[0-9]+(?:\.[0-9]+)?)\s*([KMB%]?)"
    a=re.fullmatch(pattern,actual.replace(",",""))
    f=re.fullmatch(pattern,forecast.replace(",",""))
    if not a or not f or a[2]!=f[2]: return ""
    delta=Decimal(a[1])-Decimal(f[1])
    unit=" percentage points" if a[2]=="%" else (" "+a[2] if a[2] else "")
    return f"{delta:+f}{unit}"

def reports(html, name, url):
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>",html,re.I|re.S):
        date=re.search(r'<td\b[^>]*id="(?:actualValueDate|nextValueDate)"[^>]*>',row)
        if not date or 'data-time-unknown="0"' not in date[0]: continue
        epoch=re.search(r'data-date="(\d+)"',date[0])
        if not epoch: continue
        fields={}
        for kind in ("actual","forecast","previous"):
            match=re.search(r'<td\b[^>]*class="event-table__'+kind+r'[^"]*"[^>]*>(.*?)</td>',row,re.S)
            fields[kind]=plain(match[1]) if match else ""
        fields["surprise"]=surprise(fields["actual"],fields["forecast"])
        yield int(epoch[1])//1000, name, "MetaQuotes", {"url":url,"kind":"Indicator","values":fields}

def published(xml, source):
    channel=ElementTree.fromstring(xml.lstrip("\ufeff")).find("./channel")
    if channel is None or not channel.findall("item"):
        raise ValueError("Missing RSS channel or items")
    for item in channel.findall("item"):
        title=unescape(item.findtext("title") or "").strip()
        url=(item.findtext("link") or "").strip()
        host=urlparse(url)
        allowed="federalreserve.gov" if source=="Fed" else "fxstreet.com"
        if host.scheme!="https" or not (host.hostname==allowed or (host.hostname or "").endswith("."+allowed)): continue
        date=item.findtext("pubDate")
        if not date or not title: continue
        try: dt=parsedate_to_datetime(date)
        except (ValueError,TypeError,OverflowError): continue
        if dt.tzinfo is None: continue
        if source=="Fed":
            if "FOMC statement" in title: kind="Fed decision"
            elif item.findtext("category")=="Monetary Policy": kind="Fed announcement"
            else: continue
        else:
            if not re.search(r"\b(gold|xau/?usd|ethereum|eth/?usd|fed|oil|tariffs?|geopolitical|ceasefire|dollar|yields?)\b",title,re.I): continue
            kind="Published headline"
        yield int(dt.timestamp()),title[:300],source,{"url":url,"kind":kind}

def collect(fetch, now, cache):
    sources={FED:("Fed",None),NEWS:("FXStreet",None),**{MQ+s:("MetaQuotes",n) for s,n in INDICATORS.items()}}
    since=now-45*86400
    failures=[]
    for url,(provider,name) in sources.items():
        try:
            attempts=3 if provider=="FXStreet" else 1
            for attempt in range(attempts):
                try:
                    raw=fetch(url)
                    items=list(reports(raw,name,url) if name else published(raw,provider))
                    if not items and provider!="FXStreet": raise ValueError("No usable dated items")
                    break
                except (OSError,ValueError,ElementTree.ParseError):
                    if attempt+1==attempts: raise
                    time.sleep(2**attempt)
            for ts,title,source,metadata in items:
                if since<=ts<=now+45*86400:
                    cache[f"{source}|{ts}|{title}"]=[ts,title,source,metadata]
        except (OSError,ValueError,ElementTree.ParseError):
            failures.append(provider+": "+(name or "headlines"))
    for key,row in list(cache.items()):
        if row[0]<since: del cache[key]
    return sorted(cache.values(),key=lambda row:row[0]),failures
