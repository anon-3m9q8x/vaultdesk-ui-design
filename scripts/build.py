import sys,re,os
src,dst=sys.argv[1],sys.argv[2]
for f in sorted(os.listdir(src)):
    if not f.endswith('.dc.html'): continue
    s=open(os.path.join(src,f),encoding='utf-8').read()
    s=s.replace('<script src="./support.js"></script>\n','').replace('<script src="./support.js"></script>','')
    m=re.search(r'<helmet>(.*?)</helmet>',s,re.S); helm=m.group(1) if m else ''
    s=re.sub(r'<helmet>.*?</helmet>\s*','',s,flags=re.S)
    s=re.sub(r'<script type="text/x-dc".*?</script>\s*','',s,flags=re.S)
    s=s.replace('<x-dc>\n','').replace('<x-dc>','').replace('</x-dc>\n','').replace('</x-dc>','')
    s=s.replace('</head>',helm.strip()+'\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex">\n</head>',1)
    s=re.sub(r'href="([A-Za-z0-9]+)\.dc\.html"',r'href="\1.html"',s)
    assert '{{' not in s and 'x-dc' not in s and 'support.js' not in s, f
    open(os.path.join(dst,f.replace('.dc.html','.html')),'w',encoding='utf-8').write(s)
