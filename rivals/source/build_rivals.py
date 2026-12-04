"""Build the three original golf rivals. Usage: python build_rivals.py [output-directory] [detail, 0.5–1.0].
Requires Python 3, NumPy, SciPy and Pillow. Coordinate system is glTF (+Y up, +Z forward).
"""
import io, json, math, struct, sys
from pathlib import Path
from collections import defaultdict
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial.transform import Rotation
from scipy.interpolate import PchipInterpolator

ROOT=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
ROOT.mkdir(parents=True,exist_ok=True)
DETAIL=float(sys.argv[2]) if len(sys.argv)>2 else 1.0
if not .5<=DETAIL<=1:raise ValueError('detail should be between 0.5 and 1')
pi=np.pi
v3=lambda *a: np.array(a,float)
def unit(v):return v/max(np.linalg.norm(v),1e-10)
def sat(a):return np.clip(a,0,1)
def smooth(t):
 t=sat(t);return t*t*(3-2*t)
def rgb(c):return np.array([int(c[k:k+2],16) for k in (0,2,4)])/255
def color(c):
 s=rgb(c);return list(np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4))+[1]
def img(arr):
 buf=io.BytesIO();Image.fromarray(np.uint8(np.clip(arr*255,0,255))).save(buf,format='PNG',optimize=True);return buf.getvalue()
def materialmaps(name):
 rng=np.random.default_rng(498);sz=512 if DETAIL>=.8 else 256
 y,x=np.mgrid[:sz,:sz];u=x/sz;v=1-y/sz
 cloth=.98+.015*np.sin(x*pi*.5)*np.sin(y*pi*.5)+.008*rng.normal(size=x.shape)
 # Tileable short guard hairs. Height grain follows a continuous curving flow field.
 field=rng.normal(size=x.shape)
 elong=gaussian_filter(field,(4.7,.56),mode='wrap'); elong/=np.std(elong)
 inside=(x+np.int32(3.8*np.sin(y*2*pi/sz*3+np.sin(x*2*pi/sz*2)) + 2*np.sin(y*2*pi/sz)))%sz
 hairs=elong[y,inside];broad=gaussian_filter(field,9,mode='wrap');broad/=np.std(broad)
 fur=np.clip(.94+.035*hairs+.016*broad,.78,1.06)
 dx=(np.roll(hairs,-1,1)-np.roll(hairs,1,1))*.2;dy=(np.roll(hairs,-1,0)-np.roll(hairs,1,0))*.2
 norm=np.dstack([-dx,-dy,np.ones_like(dx)]);norm/=np.linalg.norm(norm,axis=-1,keepdims=True)
 atlas=np.empty((*x.shape,3))
 def tint(c):atlas[:]=rgb(c)
 def put(mask,c):atlas[mask]=rgb(c)
 if name=='Clementine':
  tint('c95d25')
  for low,high,c in [(.13,.17,'d57130'),(.35,.38,'e8a145'),(.43,.51,'e7a541'),(.525,.549,'ac4a24'),(.59,.69,'eee2bd'),(.70,.727,'e39948'),(.82,.836,'e09149')]:put((v>low)&(v<high),c)
 elif name=='Kush':
  tint('104638');cx=(u-.5)*12;cy=(v-.1)*3.5
  id=(np.mod(np.floor(cx+cy)+np.floor(cx-cy),2)==0)
  put(id,'326b4c')
  for yy in [.5,-.5]:
   line=np.abs(np.mod(cx+yy+cy+.5,1)-.5)<.011;put(line,'8c9b61')
   line=np.abs(np.mod(cx+yy-cy+.5,1)-.5)<.011;put(line,'8c9b61')
  front=np.minimum(abs(u-.5),1-abs(u-.5))
  cut=.65+front*2.65
  put(v>cut-.058,'d8af57');put(v>cut-.043,'193e36');put(v>cut-.020,'d2b26a');put(v>cut,'e8dfc4')
  put(v<.095,'244b3b');put((v>.036)&(v<.056),'d2af66')
 else:
  tint('693f85');front=np.abs(u-.5)
  put((front>.116+(.95-v)*.03)&(front<.20+(.95-v)*.075),'896b9c')
  put(((abs(front-(.116+(.95-v)*.03))<.003)),'b095bb')
  put(front<.008,'362847');put(front<.0023,'bda6b9');put(v<.08,'4a365f')
 return {'fur':img(np.repeat(fur[:,:,None],3,axis=2)), 'fur-normal':img(norm*.5+.5),'shirt':img(atlas*cloth[:,:,None]),'weave':img(np.repeat((cloth*.97)[:,:,None],3,axis=2))}
class Model:
 def __init__(self,name):
  self.name=name;self.P={};self.N={};self.U={};self.J={};self.W={};self.T={};self.joints=[];self.names={};self.materials=[];self.textures=materialmaps(name)
 def mat(self,n,col,rough=.7,metal=0,tex=None,normal=None):
  self.materials.append((n,col,rough,metal,tex,normal));return len(self.materials)-1
 def bone(self,n,p,parent=None):
  j=len(self.joints);self.names[n]=j;self.joints.append((n,np.array(p,float),self.names[parent] if parent else -1));return j
 def grid(self,mat,pts,uv,joints,weights,wrap=True):
  n,m=pts.shape[:2];ds=np.gradient(pts,axis=1);dt=np.gradient(pts,axis=0)
  if wrap:ds[:,0]=ds[:,-1]=(pts[:,1]-pts[:,-2])/2
  ns=np.cross(ds,dt);ns/=np.maximum(np.linalg.norm(ns,axis=2,keepdims=True),1e-12)
  # At nearly collapsed poles the adjacent latitude ring gives a stable visual normal.
  if mat not in self.P:
   for coll in [self.P,self.N,self.U,self.J,self.W,self.T]:coll[mat]=[]
  start=sum(len(a) for a in self.P[mat])
  gi=np.arange(n*m).reshape(n,m);a=gi[:-1,:-1].ravel();b=gi[:-1,1:].ravel();c=gi[1:,1:].ravel();d=gi[1:,:-1].ravel()
  tri=np.stack((a,b,c,a,c,d),1).ravel()+start
  self.P[mat].append(pts.reshape(-1,3));self.N[mat].append(ns.reshape(-1,3));self.U[mat].append(uv.reshape(-1,2));self.T[mat].append(tri)
  if isinstance(joints,str):
   js=np.zeros((n,m,4),dtype='u1');js[:,:,0]=self.names[joints];wt=np.zeros((n,m,4));wt[:,:,0]=1
  else: js=joints;wt=weights
  self.J[mat].append(js.reshape(-1,4));self.W[mat].append(wt.reshape(-1,4))
 def surface(self,mat,fn,j,nu=28,nv=14,weights=None,tile=1):
  nu=max(7,round(nu*DETAIL));nv=max(3,round(nv*DETAIL))
  aa=np.linspace(-pi,pi,nu+1);vv=np.linspace(0,1,nv+1);a,v=np.meshgrid(aa,vv)
  pts=fn(a,v);uv=np.stack(((a+pi)/(2*pi)*tile,1-v),2)
  if weights:
   fields=weights(pts,v);js=np.zeros((*v.shape,4),dtype='u1');wt=np.zeros((*v.shape,4))
   for q,(n,w) in enumerate(fields):js[:,:,q]=self.names[n];wt[:,:,q]=w
   self.grid(mat,pts,uv,js,wt)
  else:self.grid(mat,pts,uv,j,None)
 def ell(self,mat,pos,rad,j,rot=None,nu=25,nv=15,weights=None,shape=1):
  p=np.array(pos);rad=np.array(rad)
  R=np.eye(3) if rot is None else Rotation.from_euler('xyz',rot,degrees=True).as_matrix()
  def fn(a,v):
   lat=(v-.5)*(pi-.001);x=np.cos(lat)*np.sin(a);y=np.sin(lat);z=np.cos(lat)*np.cos(a)
   xyz=np.stack((x,y,z),2);xyz=np.sign(xyz)*abs(xyz)**shape
   return (xyz*rad)@R.T+p
  self.surface(mat,fn,j,nu,nv,weights)
 def profile(self,mat,levels,j,nu=46,nv=26,weights=None):
  ll=np.array(levels);ys=ll[:,0];spl=PchipInterpolator(ys,ll[:,1:],axis=0)
  def fn(a,v):
   y=ys[0]+v*(ys[-1]-ys[0]);d=spl(y)
   return np.stack([d[:,:,0]*np.sin(a),y,d[:,:,1]*np.cos(a)+d[:,:,2]],2)
  self.surface(mat,fn,j,nu,nv,weights)
 def tube(self,mat,points,radii,j,nu=14,nv=None,weights=None):
  points=np.array(points,float);r=np.asarray(radii,float)
  if r.ndim==1:r=np.column_stack([r,r])
  t=np.linspace(0,1,len(points));P=PchipInterpolator(t,points,axis=0);R=PchipInterpolator(t,r,axis=0)
  def fn(a,v):
   c=P(v);ax=P(v,1);ax/=np.maximum(np.linalg.norm(ax,axis=2,keepdims=True),1e-9)
   zm=np.cross(ax,[0,0,1]);bad=np.linalg.norm(zm,axis=2)<.12
   if np.any(bad):zm[bad]=np.cross(ax[bad],[0,1,0])
   zm/=np.maximum(np.linalg.norm(zm,axis=2,keepdims=True),1e-9);fw=np.cross(zm,ax)
   w=R(v)
   return c+np.sin(a)[:,:,None]*zm*w[:,:,0,None]+np.cos(a)[:,:,None]*fw*w[:,:,1,None]
  self.surface(mat,fn,j,nu,nv or max(len(points)*2,6),weights)
 def loop(self,mat,points,rad,j,nu=8):
  nu=max(5,round(nu*DETAIL));points=np.asarray(points,float);nn=len(points)
  # Parameterised curve with a stable parallel-transport radial frame. Rounded end caps.
  d=np.gradient(points,axis=0);d/=np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-9)
  ref=np.eye(3)[np.argmin(np.abs(d[0]))];right=unit(np.cross(d[0],ref));rr=[]
  for t in d:
   right=unit(right-np.dot(t,right)*t);rr.append(right)
  rr=np.array(rr);f=np.cross(rr,d);a=np.linspace(-pi,pi,nu+1);radi=np.broadcast_to(rad,(nn,)).copy();radi[0]*=.18;radi[-1]*=.18
  pts=points[:,None,:]+radi[:,None,None]*(np.sin(a)[None,:,None]*rr[:,None,:]+np.cos(a)[None,:,None]*f[:,None,:])
  u,v=np.meshgrid((a+pi)/(2*pi),np.linspace(1,0,nn));self.grid(mat,pts,np.stack((u,v),2),j,None)
 def write(self,clips):
  data=bytearray();views=[];acc=[]
  def binary(raw,target=None):
   data.extend(b'\0'*(-len(data)%4));at=len(data);data.extend(raw);v={'buffer':0,'byteOffset':at,'byteLength':len(raw)}
   if target:v['target']=target
   views.append(v);return len(views)-1
  def accessor(arr,dtype,kind,ctype,target=None,limits=False):
   arr=np.ascontiguousarray(arr,dtype);ac={'bufferView':binary(arr.tobytes(),target),'type':kind,'componentType':ctype,'count':len(arr)}
   if limits:
    aa=arr.reshape(len(arr),-1);ac.update(min=aa.min(0).tolist(),max=aa.max(0).tolist())
   acc.append(ac);return len(acc)-1
  textures=list(self.textures);images=[{'name':n,'bufferView':binary(self.textures[n]),'mimeType':'image/png'} for n in textures]
  materials=[]
  for name,col,rough,metal,tex,norm in self.materials:
   pbr={'baseColorFactor':color(col),'roughnessFactor':rough,'metallicFactor':metal}
   mat={'name':name,'pbrMetallicRoughness':pbr,'doubleSided':False}
   if tex:pbr['baseColorTexture']={'index':textures.index(tex)}
   if norm:mat['normalTexture']={'index':textures.index(norm),'scale':.26}
   materials.append(mat)
  prims=[];triangle_count=0
  for m in sorted(self.P):
   attrs={}
   for k,ds,dt,typ,ct in [('POSITION',self.P,'<f4','VEC3',5126),('NORMAL',self.N,'<f4','VEC3',5126),('TEXCOORD_0',self.U,'<f4','VEC2',5126),('JOINTS_0',self.J,'u1','VEC4',5121),('WEIGHTS_0',self.W,'<f4','VEC4',5126)]:
    attrs[k]=accessor(np.concatenate(ds[m]),dt,typ,ct,34962,k=='POSITION')
   tri=np.concatenate(self.T[m]);assert tri.max()<65535
   triangle_count+=len(tri)//3
   prims.append({'attributes':attrs,'indices':accessor(tri,'<u2','SCALAR',5123,34963),'material':m})
  nodes=[{'name':self.name,'mesh':0,'skin':0}]
  for n,(name,pos,par) in enumerate(self.joints):
   offset=pos if par<0 else pos-self.joints[par][1];kids=[1+j for j,(_,_,p) in enumerate(self.joints) if p==n]
   nd={'name':name,'translation':offset.tolist()}
   if kids:nd['children']=kids
   nodes.append(nd)
  ib=np.tile(np.eye(4),(len(self.joints),1,1));ib[:,:3,3]=-np.array([a[1] for a in self.joints]);ibaccess=accessor(ib.transpose(0,2,1).reshape(-1,16),'<f4','MAT4',5126)
  animations=[]
  for cname,(times,anim) in clips.items():
   inp=accessor(times,'<f4','SCALAR',5126,limits=True);sam=[];chs=[]
   for (j,kind),value in anim.items():
    xs=Rotation.from_euler('xyz',value,degrees=True).as_quat() if kind=='rotation' else np.array(value)
    if kind=='rotation':
     for i in range(1,len(xs)):
      if np.dot(xs[i-1],xs[i])<0:xs[i]*=-1
    out=accessor(xs,'<f4','VEC4' if kind=='rotation' else 'VEC3',5126)
    chs.append({'sampler':len(sam),'target':{'node':1+self.names[j],'path':kind}})
    sam.append({'input':inp,'output':out,'interpolation':'LINEAR'})
   animations.append({'name':cname,'channels':chs,'samplers':sam})
  g={'asset':{'version':'2.0','generator':'Putt Putt Give / rival character studio'},'scene':0,'scenes':[{'nodes':[0,1]}],'nodes':nodes,'meshes':[{'name':self.name+'_full','primitives':prims}],'skins':[{'name':self.name+'_rig','joints':list(range(1,len(nodes))),'skeleton':1,'inverseBindMatrices':ibaccess}],'animations':animations,'materials':materials,'images':images,'textures':[{'source':i,'sampler':0} for i in range(len(images))],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],'bufferViews':views,'accessors':acc,'buffers':[{'byteLength':len(data)}]}
  js=json.dumps(g,separators=(',',':')).encode();js+=b' '*(-len(js)%4);data.extend(b'\0'*(-len(data)%4))
  target=ROOT/(self.name+'.glb');target.write_bytes(struct.pack('<4sII',b'glTF',2,len(js)+len(data)+28)+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(data),0x004e4942)+data)
  return {'file':target.name,'name':self.name,'triangles':triangle_count,'joint_count':len(self.joints),'embedded_textures':len(images),'materials':len(prims),'clips':list(clips)}
def create(name):
 M=Model(name);C=name=='Clementine';K=name=='Kush';H=name=='Haze'
 choose=lambda a,b,c:a if C else (b if K else c)
 wide=choose(1.08,1.02,.87);headw=choose(.190,.190,.159)
 chest=choose(.234,.220,.187);neckz=choose(.010,.011,.027)
 fur=M.mat('Guard fur',choose('9f6539','343638','eee6d4'),.90,0,'fur','fur-normal')
 darkfur=M.mat('Shadow fur',choose('795131','24282a','d7d0c4'),.91,0,'fur','fur-normal')
 cream=M.mat('Muzzle',choose('c9955d','aa865d','eee4d2'),.89,0,'fur','fur-normal')
 ear=M.mat('Inner ear',choose('8b5c43','655447','c9a79c'),.89,0,'fur','fur-normal')
 nose=M.mat('Nose velvet','292727',.43);mouth=M.mat('Lip crease','332629',.65);tongue=M.mat('Warm lower lip','a3635e',.66)
 eye=M.mat('Eyes / warm sclera','f6efdb',.23);iris=M.mat('Eyes / iris',choose('886136','715432','657c83'),.23)
 pupil=M.mat('Eyes / pupil','171a1a',.15);glint=M.mat('Catchlight','fffaf2',.1);teeth=M.mat('Ivory teeth','efdfbc',.38)
 shirt=M.mat('Signature shirt','ffffff',.8,0,'shirt');base=M.mat('Collar and sleeves',choose('cb672e','eee4c9','76528d'),.85,0,'weave')
 trim=M.mat('Edge piping',choose('f5d599','ddbd79','c7b3cd'),.63);dark=M.mat('Dark clothing detail',choose('a54b21','184939','473152'),.79,0,'weave')
 pants=M.mat('Trousers',choose('decaa8','d7cfb4','ded8de'),.84,0,'weave');seam=M.mat('Twill decorative seam',choose('b99e79','b1a58c','b7adba'),.84)
 leather=M.mat('Belt / leather',choose('674a39','50473a','69576a'),.54);metal=M.mat('Hardware','ceaa73',.32,.64)
 shoe=M.mat('Trainer / leather','eeeadd',.48);sole=M.mat('Sole / rubber',choose('665747','405b4b','654971'),.7)
 glove=M.mat('Glove / warm white','f3ede0',.61,0,'weave');accent=M.mat('Cap and shoe accent',choose('d67928','276448','8e60a5'),.72,0,'weave')
 sig=M.mat('Team embroidery',choose('eb9b37','c9b06b','c8c1df'),.5)
 # Right-handed A stance. Each foot, palm and toe gets a named attachment point.
 M.bone('root',(0,0,0));M.bone('pelvis',(0,.78,0),'root');M.bone('spine',(0,.89,0),'pelvis')
 M.bone('chest',(0,1.064,0),'spine');M.bone('neck',(0,1.24,neckz),'chest');M.bone('head',(0,1.35,neckz),'neck')
 arms={};legs={}
 for s,k in [(1,'L'),(-1,'R')]:
  A=v3(s*chest*.81,1.187,.004);E=v3(s*(chest+.096),.971,.034);W=v3(s*(chest+.170),.790,.092);hand=W+v3(s*.018,-.054,.020)
  arms[k]=(A,E,W,hand)
  M.bone(k+'_clavicle',(s*.035,1.18,.002),'chest');M.bone(k+'_upperarm',A,k+'_clavicle');M.bone(k+'_forearm',E,k+'_upperarm');M.bone(k+'_hand',W,k+'_forearm')
  M.bone(k+'_palm_socket',hand,k+'_hand')
  for q in range(4):M.bone(k+'_finger'+str(q+1),hand+v3(s*(.023-.010*q),-.015,.022-q*.012),k+'_hand')
  M.bone(k+'_thumb',hand+v3(-s*.028,-.003,.024),k+'_hand')
  hip=v3(s*.096*wide,.799,.0);knee=v3(s*.130*wide,.452,.019);foot=v3(s*.149*wide,.116,-.010)
  legs[k]=(hip,knee,foot)
  M.bone(k+'_thigh',hip,'pelvis');M.bone(k+'_shin',knee,k+'_thigh');M.bone(k+'_foot',foot,k+'_shin')
  M.bone(k+'_toe',foot+v3(0,-.059,.105),k+'_foot')
 def torsoW(pt,v):
  a=smooth((pt[:,:,1]-.83)/.16);b=smooth((pt[:,:,1]-.965)/.15);return [('pelvis',1-a),('spine',a*(1-b)),('chest',a*b)]
 # Continuous shaped chest with the stripe, argyle or tailored zip printed at garment scale.
 M.profile(shirt,[(.812,.120*wide,.080,.0),(.825,.146*wide,.103,-.003),(.850,.157*wide,.114,-.004),(.90,.167*wide,.121,-.005),(.974,.178*wide,.130,.0),(1.07,chest*.91,.138,.005),(1.151,chest,.135,.006),(1.187,chest*.97,.117,.004),(1.207,chest*.85,.101,.003),(1.231,.107,.079,.004),(1.248,.081,.062,.004)],'chest',56,40,torsoW)
 # Neck fur tucks into the collar. Blended torso for neck bend.
 M.profile(fur,[(1.18,.083,.077,neckz),(1.26,.105,.087,neckz),(1.34,choose(.110,.099,.093),.10,neckz),(1.385,.114,.105,neckz)],'neck',32,14)
 if H:
  # Upturned jacket collar cupping either side and the nape.
  for s in [-1,1]:
   M.tube(base,[(s*.035,1.23,-.068),(s*.087,1.255,-.012),(s*.100,1.278,.037),(s*.098,1.299,.060)],[(.038,.027),(.043,.031),(.041,.024),(.018,.013)],'chest',20,15)
   M.loop(trim,[(s*.099,1.20,.079),(s*.091,1.22,.093),(s*.078,1.24,.092),(s*.073,1.261,.085)],.003,'chest')
 else:
  # Soft polo collar leaves.
  for s in [-1,1]:
   M.tube(base,[(s*.044,1.239,.067),(s*.072,1.217,.081),(s*.095,1.191,.099),(s*.087,1.160,.116)],[(.021,.008),(.032,.009),(.030,.008),(.002,.002)],'chest',18,10)
  for y in [1.201,1.175]:
   M.ell(trim,(0,y,.104 if y>1.19 else .12),(.006,.006,.003),'chest',nu=10,nv=7)
 # Belt profiles, keepers, shaped metal outline and pin.
 M.profile(pants,[(.652,.118*wide,.079,-.005),(.697,.164*wide,.109,-.008),(.761,.177*wide,.122,-.009),(.828,.160*wide,.117,.001),(.867,.155*wide,.111,.0)],'pelvis',46,18)
 M.profile(leather,[(.819,.158*wide,.115,.001),(.828,.164*wide,.120,0),(.849,.163*wide,.119,0),(.856,.158*wide,.116,0)],'pelvis',50,8)
 M.loop(metal,[(-.025,.830,.122),(-.025,.849,.122),(-.019,.854,.125),(.024,.854,.125),(.029,.849,.122),(.029,.830,.119),(.024,.826,.120),(-.019,.826,.122),(-.025,.830,.122)],.0038,'pelvis',8)
 M.loop(metal,[(.001,.840,.127),(.010,.840,.128),(.028,.840,.122)],.0024,'pelvis')
 for a in [-2.65,-1.62,-.72,.72,1.62,2.65]:
  M.ell(pants,(np.sin(a)*.162*wide,.839,np.cos(a)*.119),(.009,.025,.007),'pelvis',nu=12,nv=8)
 # Short-tail silhouette from behind.
 M.ell(fur,(0,.818,-.126),(.049,.052,.046),'pelvis',rot=[-12,0,0],nu=22,nv=14)
 for s,k in [(1,'L'),(-1,'R')]:
  A,E,W,hand=arms[k];hip,knee,foot=legs[k]
  def armW(p,v):
   t=smooth((v-.38)/.22);return [(k+'_upperarm',1-t),(k+'_forearm',t)]
  def legW(p,v):
   t=smooth((v-.41)/.20);return [(k+'_thigh',1-t),(k+'_shin',t)]
  # A single trouser surface crosses the bent knee. Vary hem and knee folds by side.
  P=[hip+v3(0,.025,0),.83*hip+.17*knee,.56*hip+.44*knee,.22*hip+.78*knee,knee,knee*.90+foot*.10,knee*.73+foot*.27,knee*.37+foot*.63,knee*.16+foot*.84,foot+v3(0,.03,0),foot+v3(0,.01,.002)]
  radi=[(.099,.109),(.108,.117),(.101,.107),(.086,.091),(.083,.089),(.084,.088),(.079,.079),(.069,.074),(.074,.079),(.078,.079),(.064,.064)]
  M.tube(pants,P,radi,k+'_thigh',32,30,legW)
  # Curved welt and side seam at hip.
  M.loop(seam,[(s*.110*wide,.826,.083),(s*.125*wide,.809,.081),(s*.153*wide,.785,.061),(s*.162*wide,.753,.043)],.0021,'pelvis')
  forecolor=base if H else fur
  M.tube(forecolor,[A+v3(-s*.072,.036,-.006),A+v3(-s*.048,.040,-.003),A+v3(-s*.020,.025,0),.8*A+.2*E,.32*A+.68*E,E,.82*E+.18*W,.52*E+.48*W,.15*E+.85*W,W],[(.006,.008),(.043,.048) if H else (.026,.029),(.073,.078) if H else (.042,.048),(.085,.084) if H else (.052,.054),(.072,.074) if H else (.062,.064),(.064,.067),(.067,.068),(.062,.057),(.049,.048),(.043,.040)],k+'_upperarm',30,23,armW)
  if not H:
   end=.26*A+.74*E
   M.tube(base,[A+v3(-s*.066,.037,-.006),A+v3(-s*.046,.038,-.002),A+v3(-s*.018,.027,0),.76*A+.24*E,.42*A+.58*E,end],[.006,.047,.074,.093,.084,.079],k+'_upperarm',30,16)
   for along,rad,w,col in ([(.60,.085,.034,trim),(.66,.083,.017,trim),(.746,.079,.008,dark)] if C else [(.723,.080,.015,trim)]):
    M.tube(col,[A*(1-along)+E*along,A*(1-along-w)+E*(along+w)],[rad,rad-.0008],k+'_upperarm',30,5)
  else:
   M.tube(dark,[.22*E+.78*W,.10*E+.90*W,W+v3(s*.003,-.006,.002)],[.054,.051,.047],k+'_forearm',26,10)
   M.loop(trim,[A+v3(s*.065,.023,.032),.65*A+.35*E+v3(s*.073,0,.024),.3*A+.7*E+v3(s*.062,.008,.022),E+v3(s*.058,0,.021)],.0043,k+'_upperarm')
  handmat=glove if s==1 else fur
  M.tube(handmat,[W+v3(-s*.010,.022,-.006),W+v3(s*.001,0,0),W+v3(s*.009,-.026,.010),hand],[(.033,.032),(.041,.038),(.041,.036),(.033,.035)],k+'_hand',24,11)
  M.ell(handmat,hand,(.043,.061,.039),k+'_hand',rot=[-12,0,-s*20],nu=22,nv=14)
  # A white glove on the lead hand. Sculpted fingers and a fitted cuff.
  if s==1:
   M.tube(glove,[W+v3(-s*.003,.009,-.003),W+v3(s*.005,-.014,.006)],[.049,.047],k+'_hand',24,8)
   M.ell(accent,W+v3(s*.035,-.005,-.014),(.014,.012,.005),k+'_hand',rot=[10,s*38,8],nu=12,nv=8)
  for q in range(4):
   nr=k+'_finger'+str(q+1);pt=M.joints[M.names[nr]][1];ln=[.041,.055,.049,.038][q]
   M.tube(handmat,[pt+v3(-s*.006,.011,0),pt,pt+v3(s*.003,-ln*.55,.006),pt+v3(-s*.006,-ln,.008),pt+v3(-s*.007,-ln-.005,.007)],[.015,.015,.013,.010,.002],nr,12,11)
  pt=M.joints[M.names[k+'_thumb']][1];M.tube(handmat,[pt+v3(s*.006,.019,-.008),pt,pt+v3(-s*.012,-.018,.010),pt+v3(-s*.009,-.031,.016)],[.016,.019,.015,.006],k+'_thumb',14,9)
  # Trainer sole insert, shaped upper, overlays, tongue and stitched laces. +Z points to the toe.
  x=foot[0];z=foot[2];j=k+'_foot'
  M.ell(sole,(x,.035,z+.047),(.084,.031,.151),j,rot=[4,s*6,0],shape=.77,nu=32,nv=12)
  M.ell(shoe,(x,.048,z+.047),(.085,.035,.150),j,rot=[4,s*6,0],shape=.79,nu=32,nv=15)
  M.ell(shoe,(x,.084,z+.050),(.082,.064,.142),j,rot=[7,s*6,0],shape=.83,nu=32,nv=17)
  M.ell(dark,(x,.108,z-.024),(.074,.042,.064),j,nu=28,nv=14)
  M.ell(shoe,(x,.125,z+.058),(.046,.029,.060),j,rot=[19,0,0],nu=22,nv=14)
  M.loop(accent,[(x+s*.045,.109,z-.057),(x+s*.071,.088,z-.023),(x+s*.081,.074,z+.031),(x+s*.084,.069,z+.052),(x+s*.078,.075,z+.075)],.009,j)
  for ii in range(4):
   zz=.039+ii*.014;y=.155-ii*.006
   M.loop(glove,[(x-.037,y-.008,z+zz),(x-.017,y,z+zz+.005),(x+.015,y+.001,z+zz+.004),(x+.038,y-.008,z+zz+.008)],.0034,j)
 # Form the cranium around the muzzle. The three head outlines differ substantially in side profile.
 mid=choose(1.465,1.453,1.477);cz=choose(.015,.017,.034);h=headw
 levels=[(-.180,.29,.36,-.005),(-.156,.66,.66,.006),(-.107,.91,.81,.006),(-.048,1.014,.92,.002),(.009,1.01,.94,.000),(.069,.92,.90,-.008),(.121,.73,.75,-.016),(.159,.45,.51,-.010),(.177,.009,.016,.0)]
 M.profile(fur,[(mid+y,w*h,d*h,cz+shift) for y,w,d,shift in levels],'head',56,36)
 for s in [-1,1]:
  # Rounded ears have a distinct darker inner concha and warm recessed centre.
  ea=v3(s*h*.855,mid+.122,cz-.006);es=choose(.053,.055,.046)
  M.ell(fur,ea,(es,.058 if not H else .052,.036),'head',rot=[-6,s*18,-s*12],nu=28,nv=18)
  M.ell(ear,ea+v3(s*.003,.002,.022),(es*.68,.040 if not H else .034,.017),'head',rot=[-6,s*18,-s*12],nu=24,nv=13)
  M.ell(darkfur,ea+v3(s*.002,-.002,.032),(es*.36,.019,.008),'head',rot=[-6,s*18,-s*12],nu=20,nv=12)
  # Cheek ruff follows cheek, with a few broad tapered locks on each side.
  for idx in range(5):
   sy=mid+.007-idx*.018;xx=h*(.88-.019*idx);zz=cz+.04+idx*.011
   M.tube(fur,[(s*(xx-.015),sy+.015,zz),(s*xx,sy,zz),(s*(xx+choose(.019,.012,.010)),sy-.016,zz-.006),(s*(xx+.010),sy-.035,zz-.012)],[(.022,.025),(.024,.022),(.013,.013),(.001,.001)],'head',14,11)
 # Bridge, lip pocket and underjaw. Side smile curves turn up toward cheek.
 snlen=choose(.144,.132,.155);fw=cz+h*.54;target=fw+snlen*.96;nosey=mid-.012
 M.ell(cream,(0,mid-.092,fw+.053),(h*.70,.070,snlen*.79),'head',rot=[-3,0,0],nu=34,nv=17)
 if C:
  M.ell(mouth,(0,mid-.087,fw+.074),(h*.50,.026,snlen*.64),'head',rot=[-4,0,0],nu=33,nv=16)
 if C:
  M.ell(tongue,(0,mid-.102,fw+.102),(.046,.008,.050),'head',rot=[-10,0,0],nu=24,nv=10)
 M.ell(cream,(0,mid-.037,fw+.053),(h*.67,.065,snlen*.84),'head',rot=[7,0,0],nu=40,nv=21)
 for s in [-1,1]:
  M.ell(cream,(s*.047,mid-.044,fw+.062),(.068,.051,snlen*.73),'head',rot=[7,s*12,0],nu=27,nv=17)
  M.loop(mouth,[(s*.003,mid-.082,fw+.155),(s*.028,mid-.084,fw+.153),(s*.053,mid-.081,fw+.149),(s*.073,mid-.077,fw+.139),(s*.092,mid-.070,fw+.122),(s*.104,mid-.062,fw+.102),(s*.110,mid-.055,fw+.088)],.0028 if C else .0022,'head')
  if C:M.tube(teeth,[(s*.061,mid-.078,fw+.143),(s*.061,mid-.084,fw+.142),(s*.063,mid-.088,fw+.141)],[.004,.003,.001],'head',11,8)
 # Map the smile onto the actual forward surface of both muzzle halves and underjaw.
 # This keeps the line visible in front and in three-quarter view.
 features=[((0,mid-.092,fw+.053),(h*.70,.070,snlen*.79),(-3,0,0)),((0,mid-.037,fw+.053),(h*.67,.065,snlen*.84),(7,0,0))]
 for side in [-1,1]:features.append(((side*.047,mid-.044,fw+.062),(.068,.051,snlen*.73),(7,side*12,0)))
 def front_at(x,y):
  vals=[]
  for cnt,rad,eul in features:
   RR=Rotation.from_euler('xyz',eul,degrees=True).as_matrix();Q=RR@np.diag(1/np.array(rad)**2)@RR.T;o=np.array([x-cnt[0],y-cnt[1],0]);aa=Q[2,2];bb=2*np.dot(Q[2,:],o);cc=np.dot(o,Q@o)-1;disc=bb*bb-4*aa*cc
   if disc>=0:vals.append(cnt[2]+(-bb+np.sqrt(disc))/(2*aa))
  return max(vals,default=cz+.120)
 pts=[];rr=[]
 for t in np.linspace(-1,1,35):
  x=t*h*.56;y=mid-.091+choose(.027,.013,.024)*abs(t)**2 + (.006*t if H else 0)
  pts.append([x,y,front_at(x,y)+.0012]);rr.append(choose(.0039,.0024,.0028)*(1-.65*abs(t)**3))
 M.loop(mouth,pts,rr,'head')
 # Nose has a broad, flattened triangular bridge and two dark nostrils.
 M.profile(nose,[(nosey-.032,.010,.010,target+.027),(nosey-.023,.033,.019,target+.030),(nosey-.006,.049,.028,target+.028),(nosey+.010,.050,.024,target+.025),(nosey+.022,.041,.018,target+.020),(nosey+.024,.014,.006,target+.017)],'head',36,16)
 for s in [-1,1]:
  M.ell(pupil,(s*.028,nosey+.001,target+.048),(.0125,.0065,.005),'head',rot=[9,s*20,-s*17],nu=16,nv=9)
 # Hooded readable eyes, irises, catchlights and shaped brows.
 for s in [-1,1]:
  ey=mid+choose(.047,.045,.051);ex=choose(.076,.078,.064)*s;ez=cz+choose(.147,.144,.134)
  M.ell(darkfur,(ex,ey-.001,ez-.001),(.044,.043,.021),'head',rot=[0,s*24,-s*10],nu=26,nv=16)
  M.ell(eye,(ex,ey,ez+.006),(.039,.035 if C else .030,.018),'head',rot=[0,s*20,-s*8],nu=26,nv=16)
  M.ell(iris,(ex-s*.003,ey-.001,ez+.022),(.021,.025 if C else .0205,.007),'head',rot=[0,s*19,0],nu=22,nv=14)
  M.ell(pupil,(ex-s*.004,ey,ez+.028),(.0118,.016,.004),'head',rot=[0,s*16,0],nu=22,nv=13)
  M.ell(glint,(ex-.005,ey+.008,ez+.032),(.005,.005,.0025),'head',nu=12,nv=8)
  tilt=choose(.011,.018,.009)
  M.loop(darkfur,[(ex-s*.039,ey+.012,ez+.015),(ex-s*.025,ey+.026,ez+.020),(ex,ey+.033,ez+.019),(ex+s*.023,ey+.029,ez+.012),(ex+s*.037,ey+.016,ez+.006)],.003,'head')
  M.tube(darkfur,[(ex-s*.038,ey+.043-tilt,ez+.0),(ex-s*.022,ey+.044-tilt*.4,ez+.005),(ex+s*.009,ey+.046+tilt*.4,ez-.003),(ex+s*.033,ey+.04+tilt,ez-.014)],[(.003,.004),(.010,.009),(.011,.008),(.002,.002)],'head',15,12)
 # Headwear and identifying silhouettes. Clementine has an open visor above a forelock.
 if C:
  M.profile(accent,[(mid+.071,h*.91,h*.88,cz-.009),(mid+.080,h*.942,h*.91,cz-.008),(mid+.104,h*.89,h*.88,cz-.012),(mid+.111,h*.85,h*.84,cz-.014)],'head',53,9)
  M.profile(dark,[(mid+.072,h*.916,h*.886,cz-.009),(mid+.077,h*.937,h*.906,cz-.008)],'head',52,4)
  for ix,(x,high) in enumerate([(-.055,.166),(-.023,.186),(.020,.194),(.054,.174)]):
   M.tube(darkfur if ix==0 else fur,[(x,mid+.129,cz+.021),(x*.93,mid+.156,cz+.041),(x+.012,mid+high,cz+.044),(x+.023,mid+high+.005,cz+.026)],[(.029,.029),(.026,.025),(.013,.010),(.001,.001)],'head',15,13)
 elif K:
  M.profile(accent,[(mid+.063,h*.92,h*.87,cz-.009),(mid+.089,h*.95,h*.92,cz-.006),(mid+.141,h*.89,h*.90,cz-.014),(mid+.199,h*.77,h*.75,cz-.012),(mid+.204,h*.57,h*.56,cz-.010),(mid+.198+.010,h*.014,h*.020,cz-.012)],'head',50,27)
  brim_part=len(M.P[accent]);M.profile(accent,[(mid+.053,h*1.12,h*1.08,cz+.012),(mid+.057,h*1.21,h*1.18,cz+.011),(mid+.064,h*1.19,h*1.18,cz+.007),(mid+.088,h*1.02,h*1.0,cz-.002),(mid+.103,h*.927,h*.91,cz-.007)],'head',58,16)
  for geom in M.P[accent][brim_part:]:
   geom[:,1]+=.082*(geom[:,2]-cz)
  M.profile(trim,[(mid+.106,h*.935,h*.918,cz-.007),(mid+.118,h*.924,h*.915,cz-.009)],'head',52,6)
 else:
  M.profile(accent,[(mid+.064,h*.95,h*.94,cz-.010),(mid+.085,h*.949,h*.94,cz-.009),(mid+.132,h*.852,h*.842,cz-.014),(mid+.162,h*.68,h*.67,cz-.019),(mid+.187,h*.37,h*.40,cz-.024),(mid+.196,h*.01,h*.02,cz-.025)],'head',53,24)
  M.ell(dark,(0,mid+.194,cz-.026),(.015,.009,.015),'head',nu=15,nv=8)
  for angle in [-1.0,0,1.0]:
   pts=[]
   for yr,rn in [(.074,.951),(.098,.934),(.133,.854),(.164,.677),(.188,.371),(.197,.06)]:
    pts.append((h*rn*np.sin(angle),mid+yr,cz-.016+h*rn*np.cos(angle)))
   M.loop(trim,pts,.0016,'head')
 if not K:
  # Curved bill, thin crown and contrast underside. Real volume at underside and edge.
  def visor(a,v,lower=0):
   x=np.sin(a)*np.cos((v-.5)*pi)*h*1.024
   zz=(.100+v*.127)*np.ones_like(a)+.032*np.cos(a)*np.sin(v*pi)
   yy=mid+.099+.018*v-.012*(x/(h+.001))**2+lower
   return np.stack([x,yy,zz+cz],2)
  # An oblate superquadric, curved down at side edges, avoids coplanar faces.
  def bill(a,v):
   lat=(v-.5)*(pi-.001);xx=(h*.97)*np.sin(a)*np.cos(lat)
   zz=cz+.141+.103*np.cos(a)*np.cos(lat)
   yy=mid+.099+.024*(zz-cz-.05)-.024*(xx/h)**2+.007*np.sin(lat)
   return np.stack([xx,yy,zz],2)
  M.surface(accent,bill,'head',48,14)
  for count,offset in [(0,0),(1,.008)]:
   vals=np.linspace(-1.12,1.12,30);pts=[]
   for a in vals:
    xx=(h*.97-offset)*np.sin(a)
    zz=cz+.141+(.101-offset)*np.cos(a)
    yy=mid+.104+.024*(zz-cz-.05)-.024*(xx/h)**2
    pts.append((xx,yy,zz))
   M.loop(trim if H else dark,pts,.0014,'head',7)
 # Chest embroidery is built from curves so it stays readable when the shirt is lit.
 xx=chest*.50;yy=1.11
 def zz(x,y):return .006+.138*math.sqrt(max(.10,1-(x/chest)**2))+.0015
 if C:
  px=np.linspace(0,math.tau,23);M.loop(sig,[(xx+.018*np.cos(v),yy+.017*np.sin(v),zz(xx+.018*np.cos(v),yy)) for v in px],.0026,'chest')
  for aa in [0,.9,1.9,2.9,4.0,5.0]:
   M.loop(trim,[(xx+(n*.013)*np.cos(aa),yy+(n*.012)*np.sin(aa),zz(xx+(n*.013)*np.cos(aa),yy)+.002) for n in [.15,.5,1]],.0013,'chest',6)
 elif K:
  M.loop(sig,[(xx-.021,yy-.009,zz(xx-.021,yy)),(xx-.006,yy+.009,zz(xx-.006,yy)),(xx,yy+.002,zz(xx,yy)),(xx+.010,yy+.016,zz(xx+.010,yy)),(xx+.022,yy-.007,zz(xx+.022,yy))],.0023,'chest')
 else:
  for q in range(2):
   M.loop(trim,[(xx+(k-.5)*.038,yy+q*.007+.005*np.sin(k*math.tau),zz(xx+(k-.5)*.038,yy)) for k in np.linspace(0,1,13)],.002,'chest',7)
  M.ell(metal,(0,1.196,.118),(.004,.009,.004),'chest',nu=12,nv=8)
 # Embedded clips: rest-space physical sockets are intentionally left for the shot driver.
 idle={}
 def ch(d,k,l):d[(k,'rotation')]=l
 ch(idle,'chest',[[0,0,0],[-1.15,.9,.35],[-1.55,.2,.10],[-.65,-.7,-.34],[0,0,0]])
 ch(idle,'head',[[0,0,0],[.6,-2,-.4],[.65,-.6,.1],[.3,1,.4],[0,0,0]])
 for s,k in [(1,'L'),(-1,'R')]:
  ch(idle,k+'_upperarm',[[0,0,0],[-.4,s*.26,s*.6],[-.7,0,s*.9],[-.23,-s*.2,s*.4],[0,0,0]])
 clips={'Breathing':([0,1,1.85,2.9,3.8],idle)}
 em={}
 def anim(n,full):
  a=np.array(full);ch(em,n,[np.zeros(3),a*.35,a,a*.86,a*.18,np.zeros(3)])
 anim('pelvis',choose([1,-6,-2],[2,3,1],[-2,-9,2]));anim('chest',choose([-5,11,-2],[4,-5,2],[-4,13,-7]))
 anim('head',choose([-7,-12,-7],[12,8,-4],[-5,-18,8]))
 if C:
  for s,k in [(1,'L'),(-1,'R')]:
   anim(k+'_upperarm',[-30,s*12,s*87]);anim(k+'_forearm',[-65,s*3,s*27]);anim(k+'_hand',[12,0,-s*8])
 elif K:
  anim('R_upperarm',[-77,-18,-26]);anim('R_forearm',[-78,4,-6]);anim('R_hand',[8,12,23])
  anim('L_forearm',[-10,2,4])
 else:
  anim('L_upperarm',[-35,-28,49]);anim('L_forearm',[-73,-8,15]);anim('L_hand',[-18,24,12])
  anim('R_upperarm',[2,18,-17]);anim('R_forearm',[-26,-2,-18])
 for s,k in [(1,'L'),(-1,'R')]:
  for i in range(4):anim(k+'_finger'+str(i+1),[-12 if H else -36,0,0])
 clips[choose('Citrus cheer','Captain nod','Club flourish')]=([0,.22,.70,1.05,1.55,1.85],em)
  # A held five-iron address is solved against the actual equipment sockets in metres.
 # Rotations are absolute below, then reduced to local bone deltas for glTF.
 parent_quats={};world_p={};local_q={};ident=Rotation.identity()
 def local_set(j,quaternion):local_q[j]=quaternion
 def recompute():
  for nm,pos,pa in M.joints:
   pnm=M.joints[pa][0] if pa>=0 else None;pref=parent_quats[pnm] if pnm else ident
   world_p[nm]=world_p[pnm]+pref.apply(pos-M.joints[pa][1]) if pnm else pos.copy()
   parent_quats[nm]=pref*local_q.get(nm,ident)
 def set_global(n,q):
  par=M.joints[M.names[n]][2];pref=parent_quats[M.joints[par][0]];local_set(n,pref.inv()*q);recompute()
 def align(a,b):
  a,b=unit(a),unit(b);q=np.r_[np.cross(a,b),1+np.dot(a,b)]
  return Rotation.from_quat(q/np.linalg.norm(q))
 for j,ang in [('pelvis',[2,0,0]),('spine',[10,0,0]),('chest',[3,0,0]),('neck',[10,0,0]),('head',[-2,4,0])]:local_set(j,Rotation.from_euler('xyz',ang,degrees=True))
 for side in ['L','R']:
  local_set(side+'_thigh',Rotation.from_euler('x',-3,degrees=True));local_set(side+'_shin',Rotation.from_euler('x',3,degrees=True))
 recompute()
 tool=Rotation.from_euler('xyz',[-7,-78,2],degrees=True)
 face=np.array([.2592398797,-.8924994987,.0272124875])
 trail=np.array([.0198308422,-.0826285092,.0020657127])
 rig_scale=choose(1,.968,1.065);clubsize=1.*rig_scale
 origin=np.array([-.011,.021335/rig_scale-tool.apply(face)[1],.233])
 grip_errors=[]
 for ss,side in [(1,'L'),(-1,'R')]:
  A,E,W,hand=arms[side];basejoint=side+'_upperarm';forejoint=side+'_forearm';palmjoint=side+'_hand'
  p_target=origin+(np.zeros(3) if side=='L' else tool.apply(trail))
  hrot=Rotation.from_euler('xyz',[14,-ss*68,-ss*10],degrees=True)
  wrist=p_target-hrot.apply(hand-W);S=world_p[basejoint];D=wrist-S;d=np.linalg.norm(D);direction=D/d
  l1=np.linalg.norm(E-A);l2=np.linalg.norm(W-E)
  if not abs(l1-l2)<d<l1+l2:raise ValueError((name,side,d,l1+l2))
  pole=np.array([ss*.15,-.035,-.17]);pole=unit(pole-np.dot(pole,direction)*direction)
  along=(l1*l1-l2*l2+d*d)/(2*d);elbow=S+direction*along+pole*np.sqrt(max(0,l1*l1-along*along))
  set_global(basejoint,align(E-A,elbow-S));set_global(forejoint,align(W-E,wrist-elbow));set_global(palmjoint,hrot)
  for jj in range(4):local_set(side+'_finger'+str(jj+1),Rotation.from_euler('x',-48+jj*2,degrees=True))
  recompute();grip_errors.append(np.linalg.norm(world_p[side+'_palm_socket']-p_target)*rig_scale)
 addressclip={}
 for j,q in local_q.items():
  aa=q.as_euler('xyz',degrees=True);addressclip[(j,'rotation')]=[aa,aa]
 clips['Five iron address']=([0,1],addressclip)
 address={'club':'iron_seed.glb','translation_m':(origin*rig_scale).tolist(),'quaternion_xyzw':tool.as_quat().tolist(),'scale':clubsize,'ball_center_m':((origin+tool.apply(face))*rig_scale).tolist(),'lead_palm':'L_palm_socket','trail_palm':'R_palm_socket','estimated_bind_socket_error_m':float(max(grip_errors))}
 scale=choose(1.0,.968,1.065)
 for m in M.P:M.P[m]=[x*scale for x in M.P[m]]
 M.joints=[(n,p*scale,parent) for n,p,parent in M.joints]
 result=M.write(clips);result['five_iron_address']=address
 result['specialty']=choose('Power','Accuracy','Spin');result['club']=choose('Citrus Grove','Kush Valley','Purple Haze')
 bounds=np.concatenate([vv for attrs in M.P.values() for vv in attrs]);result['height_m']=round(float(np.ptp(bounds[:,1])),4)
 return result
if __name__=='__main__':
 models=[create(n) for n in ['Clementine','Kush','Haze']]
 print(json.dumps(models,indent=2));(ROOT/'catalogue.json').write_text(json.dumps({'format':'glTF 2.0, Y-up, front +Z, metres','roles':'Tournament rivals, original model pass. Boofio remains the default player.','models':models},indent=2)+'\n')
