#!/usr/bin/env python3
"""Build a public *metadata-only* catalog from a verified private snapshot.
Only the five specifically licensed CCF original papers may be included.
Never copy other statements, samples, solutions, file references or user data.
"""
import argparse, collections, gzip, hashlib, json, pathlib, re, urllib.parse
SAFE=('oj','id','title','level','tags','url','solutionUrl','aliases','estimate')
HOSTS={'lg':{'www.luogu.com.cn','www.luogu.com'},'cf':{'codeforces.com'},'at':{'atcoder.jp'},'ybt':{'ybt.ssoier.cn','bas.ssoier.cn'},'acw':{'www.acwing.com'}}
PAPERS={
 'problems/ccf/day1.pdf':('https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-07-17/846541.shtml',range(13271,13274)),
 'problems/ccf/day2.pdf':('https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-07-17/846541.shtml',range(13274,13277)),
 'problems/ccf/CSP-J2-2025.pdf':('https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-12-15/854079.shtml',range(14357,14361)),
 'problems/ccf/CSP-S2-2025.pdf':('https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-12-15/854079.shtml',range(14361,14365)),
 'problems/ccf/NOIP2025.pdf':('https://noi.ccf.org.cn/zxzy/lnzl/jszl/2025-12-15/854083.shtml',range(14635,14639)),
}
PART=re.compile(r'catalog/(cf|lg|at|ybt|acw)-\d+\.json\.gz$')
def require(ok,msg):
    if not ok: raise ValueError(msg)
def read_rows(root):
    manifest=json.loads((root/'index.json').read_text())
    require(manifest.get('version')==2,'source manifest version')
    rows=list(manifest['items'])
    for p in manifest['parts']:
        require(PART.fullmatch(p['file']),'invalid part name')
        data=(root/p['file']).read_bytes()
        require(hashlib.sha256(data).hexdigest()==p['sha256'],'source hash mismatch')
        part=json.loads(gzip.decompress(data))
        require(len(part)==p['count'],'source part count mismatch')
        rows.extend(part)
    require(len(rows)==manifest['count'],'source overall count mismatch')
    return rows

def clean(x,source,dest):
    oj=x['oj']; require(oj in HOSTS,'invalid provider')
    r={k:x[k] for k in SAFE if k in x}
    require(re.fullmatch(r'[\w.-]{1,60}',r['id'],re.ASCII) and isinstance(r['title'],str) and isinstance(r['level'],str) and isinstance(r['tags'],list) and all(isinstance(t,str) for t in r['tags']),'invalid metadata')
    for k in ('url','solutionUrl'):
        if k not in r: continue
        u=urllib.parse.urlsplit(r[k]); require(u.scheme=='https' and u.hostname in HOSTS[oj] and not u.username and not u.password and not u.port,'invalid origin')
    require('url' in r,'missing official source link')
    if oj=='acw':
        require(re.fullmatch(r'ACW[1-9]\d{0,8}',r['id']) and r['url']=='https://www.acwing.com/problem/content/'+r['id'][3:]+'/' and 'solutionUrl' not in r,'invalid AcWing link')
    p=x.get('paper')
    if isinstance(p,dict) and p.get('file') in PAPERS and r['oj']=='lg':
        url,ids=PAPERS[p['file']]
        if r['id'] in {'P'+str(i) for i in ids} and p.get('source')==url:
            data=(source/p['file']).read_bytes()
            require(data.startswith(b'%PDF') and hashlib.sha256(data).hexdigest()==p['sha256'],'CCF original hash mismatch')
            require(isinstance(p['page'],int) and 1<=p['page']<200,'CCF page invalid')
            target=dest/p['file'];target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
            r['paper']={k:p[k] for k in ('file','source','sha256','page')}
    return r

def build(source,dest):
    rows=[clean(x,source,dest) for x in read_rows(source)]
    require(len({x['id'].lower() for x in rows})==len(rows),'duplicate problem id')
    out=dest/'catalog';out.mkdir(parents=True,exist_ok=True)
    parts=[]; counts=collections.Counter(x['oj'] for x in rows)
    for oj in HOSTS:
        group=[x for x in rows if x['oj']==oj]
        for start in range(0,len(group),1600):
            part=group[start:start+1600];file=f'catalog/{oj}-{start//1600}.json.gz'
            data=gzip.compress(json.dumps(part,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
            (dest/file).write_bytes(data)
            parts.append(dict(file=file,sha256=hashlib.sha256(data).hexdigest(),count=len(part)))
    manifest=dict(version=2,count=len(rows),counts=dict(counts),items=[],parts=parts)
    (dest/'index.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    print('Public metadata:',manifest['count'],dict(counts), 'parts:',len(parts))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source',type=pathlib.Path);p.add_argument('dest',type=pathlib.Path);a=p.parse_args();build(a.source,a.dest)
