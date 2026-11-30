type Citation = {title:string; url:string};

function sourceKey(raw:string){
  try {
    const url=new URL(raw);
    if(!["https:","http:"].includes(url.protocol)||url.username||url.password)return null;
    url.hash="";
    for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);
    url.searchParams.sort();
    return url.origin+url.pathname.replace(/\/$/,"")+url.search;
  } catch {return null;}
}

// Match complete URLs so another article on the same publisher never inherits a citation.
export function citedSources(content:string,candidates:unknown):Citation[]{
  if(!Array.isArray(candidates))return [];
  const verified=new Map<string,Citation>();
  for(const item of candidates){
    if(typeof item?.url!=="string"||typeof item.title!=="string")continue;
    const key=sourceKey(item.url);
    if(key&&!verified.has(key))verified.set(key,item);
  }
  const sources:Citation[]=[];
  for(const match of content.matchAll(/https?:\/\/[^\s<>"\x60\]]+/gi)){
    let raw=match[0].replace(/[.,;:!?]+$/,"");
    while(raw.endsWith(")") && (raw.match(/\)/g)?.length??0)>(raw.match(/\(/g)?.length??0))raw=raw.slice(0,-1);
    const key=sourceKey(raw),source=key&&verified.get(key);
    if(key&&source){sources.push(source);verified.delete(key);}
  }
  return sources;
}
