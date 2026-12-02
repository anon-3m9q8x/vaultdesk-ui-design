import re,sys,os
src=sys.argv[1]
SKIP={'KinkoMainDark.dc.html','KinkoMobileDetailDark.dc.html','KinkoSettingsDark.dc.html'}  # 手で調整済みのため再生成しない
BRASS=('#C8962E','#E2C275','#A97A1F','160deg')
def g(st,prop):
    m=re.search(r'(?:^|;)\s*'+prop+r'\s*:\s*([^;]+)',st); return m.group(1).strip() if m else ''
def sub(st,prop,val):
    return re.sub(r'((?:^|;)\s*'+prop+r'\s*:\s*)([^;]+)',lambda m:m.group(1)+val,st,count=1)
def conv_style(st,tag=''):
    bg=g(st,'background')+' '+g(st,'background-color'); col=g(st,'color')
    up=bg.upper()
    brass=any(b.upper() in up for b in BRASS)
    ink_bg='#172435' in up
    paper_btn=tag not in ('input','textarea','select') and ('#F1ECE0' in up or '#FBF7EC' in up) and col.upper()=='#172435' and 'border-radius' in st and 'width: 1440px' not in st and 'width: 390px' not in st
    if ink_bg:
        st=re.sub(r'#172435','#D4A644',st,flags=re.I)
        if col: st=sub(st,'color','#172435')
        return st
    if paper_btn:
        st=re.sub(r'#F1ECE0|#FBF7EC','#ECE6D8',st,flags=re.I); return st
    if brass:
        st=st.replace('#E2C275','#E6C67A').replace('#C8962E','#D4A644').replace('#A97A1F','#B08327')
        return st
    # 背景・面
    rep=[('#F1ECE0','#171D1B'),('#FBF7EC','#212A27'),('#E6DFCF','#222B28'),('#FFFFFF','#1B2321'),('#ffffff','#1B2321'),
         ('#2B7460','#1D4D40'),('#123A30','#0B231D'),('#174438','#0E2620'),
         ('rgba(251,247,236','rgba(33,42,39'),('rgba(43,116,96','rgba(29,77,64'),('rgba(18,58,48,.55)','rgba(0,0,0,.62)'),
         ('#D9D2C0','#8C8F86'),('#BDB5A1','#6E716A')]
    # 色(文字)は先に退避
    colval=col
    for a,b in rep: st=re.sub(re.escape(a),b,st,flags=re.I)
    # 緑の面
    st=re.sub(r'(background[^;]*)#1F5A4A',r'\1#12322A',st,flags=re.I)
    st=re.sub(r'(border[^;]*)#1F5A4A',r'\1#3E8E77',st,flags=re.I)
    # 罫線・影
    st=re.sub(r'(border[^;:]*:[^;]*)rgba\(23,36,53,([.\d]+)\)',lambda m:m.group(1)+'rgba(236,230,216,.16)' if float(m.group(2))<.3 else m.group(1)+'rgba(236,230,216,.4)',st)
    st=re.sub(r'(box-shadow[^;]*)rgba\(23,36,53,',r'\1rgba(0,0,0,',st)
    st=re.sub(r'(background[^;]*)rgba\(23,36,53,([.\d]+)\)',r'\1rgba(236,230,216,\2)',st)
    st=re.sub(r'(border[^;]*)#172435',r'\1#ECE6D8',st,flags=re.I)
    # 文字色
    if colval:
        c=colval.upper(); m={'#172435':'#ECE6D8','#4E5868':'#A7AEA6','#F1ECE0':'#ECE6D8','#FBF7EC':'#ECE6D8','#1F5A4A':'#5FB49A','#B5412B':'#E0705A','#C8962E':'#E6C67A','#A97A1F':'#E6C67A','#E2C275':'#E6C67A'}
        st=sub(st,'color',m.get(c,colval))
    # 朱の面は少しだけ落とす（文字は明色）
    st=re.sub(r'(background[^;]*)#B5412B',r'\1#A23A26',st,flags=re.I)
    st=re.sub(r'(border[^;]*)#B5412B',r'\1#E0705A',st,flags=re.I)
    st=st.replace('mix-blend-mode: multiply','mix-blend-mode: overlay').replace('opacity: .10','opacity: .08')
    return st
def conv(s):
    s=re.sub(r'<(\w+)([^>]*?)style="([^"]*)"',lambda m:'<'+m.group(1)+m.group(2)+'style="'+conv_style(m.group(3),m.group(1).lower())+'"',s)
    s=re.sub(r'((?:fill|stroke)=")(#F1ECE0|#FBF7EC)"',r'\1#D9D2C0"',s,flags=re.I)
    s=re.sub(r'((?:fill|stroke)=")#172435"',r'\1#ECE6D8"',s,flags=re.I)
    s=re.sub(r'(a\{color:)#172435',r'\1#ECE6D8',s); s=re.sub(r'(a:hover\{color:)#1F5A4A',r'\1#E6C67A',s)
    s=re.sub(r'<title>(.*?)</title>',lambda m:'<title>'+(m.group(1).replace('）','・ダーク）') if '）' in m.group(1) else m.group(1)+'（ダーク）')+'</title>',s,count=1)
    # 案2内リンクはダーク版へ
    s=re.sub(r'href="(Kinko[A-Za-z0-9]+?)(?<!Dark)\.dc\.html"',r'href="\1Dark.dc.html"',s)
    return s
out=[]
for f in sorted(os.listdir(src)):
    if not (f.startswith('Kinko') and f.endswith('.dc.html')) or 'Dark' in f: continue
    d=f.replace('.dc.html','Dark.dc.html')
    if d in SKIP: continue
    open(os.path.join(src,d),'w',encoding='utf-8').write(conv(open(os.path.join(src,f),encoding='utf-8').read())); out.append(d)
print(len(out))
