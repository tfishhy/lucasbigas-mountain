"""Stack a render over its reference photograph for visual comparison: pair.py render.jpg photo out.jpg"""
import sys; from PIL import Image
a,b=[Image.open(p).convert('RGB') for p in sys.argv[1:3]]; w=1280
a,b=[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in (a,b)]
o=Image.new('RGB',(w,a.height+b.height)); o.paste(a,(0,0)); o.paste(b,(0,a.height)); o.save(sys.argv[3],quality=88)
