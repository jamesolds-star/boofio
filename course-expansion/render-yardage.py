"""Regenerate the survey yardage book. Pass the archive's richmond/source folder.
Requires NumPy, Matplotlib, SciPy and GDAL. The native DSM supplies raised-feature shading."""
import json,sys
from hashlib import sha256
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates,gaussian_filter
from osgeo import gdal
import matplotlib;matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
from matplotlib.colors import to_rgb
from matplotlib import patheffects as pe
gdal.UseExceptions()
root=Path(__file__).resolve().parent; folder=Path(sys.argv[1]);j=json.loads((root/'prince7-data.mjs').read_text().split('export const data=',1)[1])
p=json.loads((root/'provenance.json').read_text());frame=j['frame'];n=frame['length'];tee=np.array(frame['teeEN']);rz=np.array(frame['forward']);rx=np.array(frame['right'])
features=j['geometry'];ds=gdal.Open(str(folder/'terrain.tif'));dsm=gdal.Open(str(folder/'first-return.tif'));tf=ds.GetGeoTransform()
assert sha256((folder/'first-return.tif').read_bytes()).hexdigest()==p['preview_surface_source_sha256']
assert sha256((folder/'terrain.tif').read_bytes()).hexdigest()==p['source_hashes_sha256']['terrain.tif']
assert tf==dsm.GetGeoTransform() and ds.RasterXSize==dsm.RasterXSize and ds.RasterYSize==dsm.RasterYSize
a=ds.ReadAsArray().astype(float);first=dsm.ReadAsArray().astype(float);raised=gaussian_filter(np.maximum(0,first-a),1.1)
def raster(grid,x,z):
 e=tee[0]+x*rx[0]+z*rz[0];nn=tee[1]+x*rx[1]+z*rz[1]
 loc=[(tf[3]-nn-.5).ravel(),(e-tf[0]-.5).ravel()]
 return map_coordinates(grid,loc,order=1).reshape(np.shape(x))
font='DejaVu Sans';serif='DejaVu Serif';ink='#183d34';bg='#f7f4e9';gold='#cc9f51';mut='#50675b'
fig=plt.figure(figsize=(15,8.5),dpi=120,facecolor=bg)
def label(x,y,text,s=12,color=ink,bold=False,**kwargs):
 return fig.text(x,y,text,ha='left',va='center',fontsize=s,fontfamily=font,color=color,fontweight='bold' if bold else 'normal',**kwargs)
fig.add_artist(plt.Rectangle((0,.833),1,.167,color='#163b32',transform=fig.transFigure,zorder=-1))
label(.037,.952,'PUTT PUTT GIVE     /     COURSE BOOK',10,'#eac987',True)
fig.text(.035,.862,'Prince’s 7th',fontfamily=serif,fontsize=40,color='#fff7de')
label(.306,.885,'Richmond Park, London',17,'#e0e8cf')
for px,teeName,dist,par,mark in [(.665,'WHITE',430,4,'#f8f4e0'),(.782,'YELLOW',409,4,'#e7c979'),(.896,'RED',403,5,'#eb9d85')]:
 label(px,.942,teeName,9,mark,True);label(px,.898,str(dist)+' yd',19,'#fff7de',True);label(px,.86,'PAR '+str(par),9,'#d6dfcf')
label(.037,.791,'HOLE PLAN',10,mut,True)
label(.756,.791,'GREEN DETAIL',10,mut,True)
main=fig.add_axes([.035,.418,.697,.348]); detail=fig.add_axes([.751,.418,.217,.348])
def mapview(ax,lim,ylim,step):
 z=np.arange(lim[0],lim[1]+step,step);y=np.arange(ylim[0],ylim[1]+step,step);Z,Y=np.meshgrid(z,y);X=-Y
 H=raster(a,X,Z);C=raster(raised,X,Z)
 dy,dx=np.gradient(H,step);shade=np.clip(.52*dy-.38*dx,-.14,.15)
 ratio=np.clip((C-2.5)/10,0,1)[:,:,None];low=np.array(to_rgb('#e4e7d3'));high=np.array(to_rgb('#869f87'))
 rgb=np.clip(low*(1-ratio)+high*ratio+shade[:,:,None]*.43,0,1)
 ax.imshow(rgb,extent=[z[0]-step/2,z[-1]+step/2,y[0]-step/2,y[-1]+step/2],origin='lower',aspect='equal',zorder=0)
 levels=np.arange(np.floor(H.min()),np.ceil(H.max())+.01,1)
 if len(levels)>1:ax.contour(Z,Y,H,levels=levels,colors='#6d8867',linewidths=.52,alpha=.40,zorder=1)
 for f in sorted(features,key=lambda f:dict(fairway=0,tee=1,green=2,bunker=3,hole=4)[f['kind']]):
  v=np.array(f['local_m']);xy=np.column_stack((v[:,1],-v[:,0]));k=f['kind']
  if k=='hole':ax.plot(*xy.T,color='#2b5946',lw=1,alpha=.62,linestyle=(0,(2.8,4.0)),zorder=3);continue
  fc,ed={'fairway':('#a6ca87','#719664'),'green':('#7db693','#296b51'),'bunker':('#eecd87','#a98248'),'tee':('#7fa686','#466a50')}[k]
  ax.add_patch(Polygon(xy,closed=True,facecolor=fc,edgecolor=ed,lw=1.1,alpha=.91,zorder=2))
 ax.scatter([0],[0],s=40,color='#294b3e',edgecolor='white',linewidth=.8,zorder=6)
 ax.scatter([n],[0],s=60,color='white',edgecolor='#2a5345',linewidth=1.15,zorder=7)
 ax.plot([n,n],[0,5.5],c='#214435',lw=1.2,zorder=8)
 ax.add_patch(Polygon([[n,5.5],[n+4,4.45],[n,3.55]],closed=True,fc='#cf8651',ec='none',zorder=8))
 ax.set_aspect('equal');ax.set_xlim(lim);ax.set_ylim(ylim);ax.set_xticks([]);ax.set_yticks([])
 for spine in ax.spines.values():spine.set_color('#99a697');spine.set_linewidth(.75)
def call(ax,what,pt,dest):
 obj=ax.annotate(what,xy=pt,xytext=dest,fontsize=8.5,fontfamily=font,fontweight='bold',color=ink,arrowprops=dict(arrowstyle='-',color=ink,linewidth=.65,shrinkA=3,shrinkB=3),zorder=8)
 obj.set_path_effects([pe.withStroke(linewidth=2.8,foreground='#f4f4e4')])
mapview(main,(-24,425),(-60,60),.5)
call(main,'MAPPED TEE',(0,0),(0,23))
call(main,'FAIRWAY',(180,-8),(150,33))
call(main,'BUNKER 1',(335.8,-15.7),(287,-40))
call(main,'BUNKER 2',(376.4,11.6),(340,33))
main.plot([0,50],[-49,-49],color=ink,lw=2);main.plot([0,0,50,50],[-47,-49,-49,-47],color=ink,lw=.6)
main.text(0,-44,'50 m',fontsize=7,color=ink)
mapview(detail,(360,406),(-23,24),.16)
call(detail,'PIN',(n,0),(394,-9));call(detail,'2',(376.4,11.6),(369,17))
mainBox=main.get_position();detailBox=detail.get_position()
# Profiles use equal metres horizontally and vertically labelled ODN; the plot has a distinct vertical scale.
label(.037,.374,'GROUND ALONG THE MAPPED HOLE LINE',10,mut,True)
ax=fig.add_axes([.060,.135,.655,.193],facecolor=bg)
path=np.array(next(f['local_m'] for f in features if f['kind']=='hole'))
lp=np.linalg.norm(np.diff(path,axis=0),axis=1);cum=np.r_[0,lp.cumsum()];s=np.linspace(0,cum[-1],int(cum[-1]*2)); x=np.interp(s,cum,path[:,0]);z=np.interp(s,cum,path[:,1]);h=raster(a,x,z)
ax.fill_between(s,h,15,color='#dae2ca');ax.plot(s,h,color='#38654f',lw=2);ax.scatter([0,s[-1]],[h[0],h[-1]],s=21,c='#bd8a49',zorder=4)
ax.set_xlim(0,cum[-1]);ax.set_ylim(np.floor(h.min())-1,np.ceil(h.max())+1);ax.set_xticks([0,100,200,300]);ax.set_yticks([15,20,25]);ax.grid(axis='y',lw=.5,color='#c1c9b8');ax.tick_params(labelcolor=mut,color='#afbaa8',labelsize=8);ax.spines[['top','right']].set_visible(False)
ax.spines[['left','bottom']].set_color('#a0ad9c');ax.set_xlabel('Metres from mapped tee',fontsize=8,color=mut);ax.set_ylabel('Metres ODN',fontsize=8,color=mut)
label(.756,.375,'TEE TO PIN',10,mut,True);label(.754,.304,f'{n:.1f} m',25,ink,True)
label(.757,.255,'Straight mapped distance',10,mut)
net=h[-1]-h[0];label(.756,.200,f'{abs(net):.1f} m downhill',16,ink,True)
label(.757,.153,'Two mapped sand bunkers',10,mut)
label(.036,.052,'Map © OpenStreetMap contributors  ·  Elevation and surface returns © Environment Agency 2022',8,mut)
label(.756,.052,'Pin and tee marks can move.',8,mut)
fig.savefig(root/'prince7-yardage-book.png',dpi=120,facecolor=fig.get_facecolor());plt.close(fig)
