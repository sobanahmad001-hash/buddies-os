import {citedSources} from "@/lib/trading-lab/cited-sources";

test("GOLD calendar reply lists the cited release once, excluding unrelated stories and URL prefixes",()=>{
  const calendar={title:"US calendar",url:"https://example.com/calendar/?utm_source=openai"};
  const candidates=[{title:"Congo cobalt",url:"https://example.com/cobalt"},calendar,{title:"France recession",url:"https://example.com/france"},calendar];
  expect(citedSources("Next release [calendar](https://example.com/calendar). See https://example.com/calendar/ and https://example.com/france-old.",candidates)).toEqual([calendar]);
  expect(citedSources("No verified external sources.",candidates)).toEqual([]);
});
