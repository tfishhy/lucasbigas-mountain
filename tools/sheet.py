"""Contact sheet: sheet.py out.jpg cols width img..."""
import sys; from PIL import Image
o,c,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); I=[Image.open(p).convert('RGB') for p in sys.argv[4:]]; h=round(I[0].height*w/I[0].width); S=Image.new('RGB',(c*w,-(-len(I)//c)*h))
for i,m in enumerate(I): S.paste(m.resize((w,h),Image.LANCZOS),(i%c*w,i//c*h))
S.save(o,quality=90)
