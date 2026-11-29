"""
Recolor the «حرکت» figure's mint clothes to a neutral colour, keeping the shading (HARAKAT.md, 2026-11-30).
The app has several palettes and finishes, so the figure wears no theme colour.

  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/harakat-recolor.py -- <in.png> <out.png> 0.56,0.51,0.46

<in.png> is the base-colour texture of the Meshy model (Image_0, 2048x2048); the last argument is the target colour
in sRGB 0..1 (taupe, the one chosen). Pixels with a hue near mint (130..190 degrees) and some saturation are blended
to the target, scaled by their own brightness so folds and shadows stay.
"""
import bpy, sys, numpy as np, math
a=sys.argv[sys.argv.index('--')+1:]; src, out, target = a[0], a[1], [float(x) for x in a[2].split(',')]
im=bpy.data.images.load(src); w,h=im.size
px=np.empty(w*h*4, dtype=np.float32); im.pixels.foreach_get(px); px=px.reshape(-1,4)
rgb=px[:,:3]; mx=rgb.max(1); mn=rgb.min(1); d=mx-mn+1e-6
sat=d/(mx+1e-6)
r,g,b=rgb[:,0],rgb[:,1],rgb[:,2]
hue=np.where(mx==r, ((g-b)/d)%6, np.where(mx==g, (b-r)/d+2, (r-g)/d+4))*60
# mint green sits near 160 degrees; soft window 130..190, and only where there is colour
hw=np.clip(1-np.abs(hue-160)/30,0,1); hw=np.clip(hw*2,0,1)
sw=np.clip((sat-0.12)/0.12,0,1)
wgt=(hw*sw)[:,None]
lum=0.2126*r+0.7152*g+0.0722*b
ref=0.69
t=np.array(target,dtype=np.float32)
new=np.clip(t[None,:]*(lum/ref)[:,None],0,1)
rgb[:]=rgb*(1-wgt)+new*wgt
im.pixels.foreach_set(px.ravel())
im.filepath_raw=out; im.file_format='PNG'; im.save()
print('CHANGED', int((wgt[:,0]>0.5).sum()), 'of', w*h)
