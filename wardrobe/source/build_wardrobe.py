"""Build fitted wardrobe GLBs from the supplied Boofio skeleton. Requires NumPy and SciPy."""
import argparse
import io
import json
import math
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
from PIL import Image

TAU = math.tau
def unit(x):
    x=np.asarray(x,float)
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-12)

def read_glb(path):
    raw=Path(path).read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    return json.loads(raw[20:20+length]),raw[28+length:]

def take(g,b,i):
    a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]
    kind=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
    size={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]
    return np.ndarray((a['count'],size),dtype=kind,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',kind.itemsize*size),kind.itemsize)).copy()

def encode(g,b,path):
    g['buffers']=[{'byteLength':len(b)}]
    j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4); binary=bytes(b)+b'\0'*(-len(b)%4)
    Path(path).write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(binary))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(binary),b'BIN\0')+binary)

def linear(c):
    value=int(c,16)
    s=np.array([(value>>16)&255,(value>>8)&255,value&255])/255
    return np.where(s<.04045,s/12.92,((s+.055)/1.055)**2.4).tolist()+[1.]

# Material slots distinguish dyed textile pieces from hard metal components.
MATS={
 'canvas':('f8e5bc',0,.83),'pine':('106657',0,.72),'pine-dark':('083e3a',0,.79),
 'jade-thread':('47ae94',0,.71),'cream-thread':('f9dda1',0,.70),'ivory':('f9ebcd',0,.68),
 'haze':('664072',.06,.47),'haze-shadow':('442a55',.01,.70),'haze-piping':('a06aab',.04,.62),
 'violet-stitch':('bb95c5',0,.78),'teal-lining':('075b5c',.12,.46),
 'gold-satin':('d49a38',.39,.31),'gold-shadow':('9c6728',.22,.45),
 'gold-piping':('f6c55e',.31,.32),'collar':('104d43',0,.72),
 'gold-thread':('e7ba61',.11,.50),'brass':('e0aa54',.81,.31),'brass-shadow':('745324',.64,.43)
}
def cloth_texture():
    # A tileable diagonal twill weave. Values apply in linear light through the glTF base-colour slot.
    size=128;y,x=np.indices((size,size));a=2*np.pi/8
    rib=(np.cos(a*(x+y*.5))+.55*np.cos(a*(x*.5-y))+.22*np.cos(a*(x*2+y*2)))
    v=np.clip(243+rib*4.8,210,255).astype('uint8')
    out=io.BytesIO();Image.fromarray(v,'L').convert('RGB').save(out,format='PNG');return out.getvalue()
class Shapes:
    def __init__(self):self.parts=defaultdict(list);self.region="body"
    def add(self,mat,pos,tris,uv=None):
        v=np.asarray(pos,float).reshape(-1,3); t=np.asarray(tris,int).reshape(-1,3)
        uv=np.asarray(uv) if uv is not None else np.column_stack((v[:,0]*7+v[:,2]*2,v[:,1]*7))
        if not len(t):return
        self.parts[mat].append((v,t,np.asarray(uv).reshape(-1,2),self.region))
    def rings(self,mat,grid,facing):
        ar=np.asarray(grid,float); rows,cols=ar.shape[:2];T=[]
        for j in range(rows-1):
            for i in range(cols):
                k=(i+1)%cols;a=j*cols+i;b=j*cols+k;c=(j+1)*cols+k;d=(j+1)*cols+i
                T.extend([(a,b,c),(a,c,d)])
        # Orient rings consistently relative to the outside at the reference vertex.
        v=ar.reshape(-1,3);n=np.cross(v[T[0][1]]-v[T[0][0]],v[T[0][2]]-v[T[0][0]])
        if n@facing<0:T=[(a,c,b) for a,b,c in T]
        uv=np.array([(i/cols*6,j/max(rows-1,1)*3) for j in range(rows) for i in range(cols)])
        self.add(mat,v,T,uv)
    def tube(self,mat,points,r=.002,sides=7,closed=False):
        p=np.asarray(points,float);N=len(p);tang=unit(np.roll(p,-1,axis=0)-np.roll(p,1,axis=0))
        if not closed:tang[0]=unit(p[1]-p[0]);tang[-1]=unit(p[-1]-p[-2])
        n=unit(np.cross(tang[0],[0,1,0] if abs(tang[0,1])<.84 else [0,0,1]));rings=[]
        for i,(pt,t) in enumerate(zip(p,tang)):
            n=unit(n-t*(n@t));b=unit(np.cross(t,n))
            rings.append([pt+r*(n*math.cos(TAU*j/sides)+b*math.sin(TAU*j/sides)) for j in range(sides)])
        if closed:rings.append(rings[0])
        self.rings(mat,rings,rings[0][0]-p[0])
    def oval(self,mat,center,radii):
        ctr=np.array(center);r=np.array(radii);nx=12;ny=8
        g=[[ctr+r*np.array([np.cos(a)*np.sin(h),np.cos(h),np.sin(a)*np.sin(h)]) for a in np.linspace(0,TAU,nx,endpoint=False)] for h in np.linspace(.01,np.pi-.01,ny)]
        self.rings(mat,g,[1,.5,0])
    def joined(self):
        for m,pieces in self.parts.items():
            v=[];tri=[];uv=[];regions=[];start=0
            for pts,t,tex,region in pieces:v.append(pts);tri.append(t+start);uv.append(tex);regions.extend([region]*len(pts));start+=len(pts)
            v=np.concatenate(v);tri=np.concatenate(tri)
            # Ring normals are averaged within each surface. Separate panels/zip hardware retain hard edges.
            n=np.zeros_like(v);cross=np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]])
            ok=np.linalg.norm(cross,axis=1)>1e-11;tri=tri[ok];cross=cross[ok]
            for i in range(3):np.add.at(n,tri[:,i],cross)
            n=unit(n);n[np.linalg.norm(n,axis=1)<.2]=[0,1,0]
            yield m,v,n,np.concatenate(uv),tri,np.asarray(regions)

class Writer:
    def __init__(self,avatar):
        self.base,self.data=read_glb(avatar);self.skin=self.base['skins'][0];self.joint_ids=self.skin['joints']
        torso=[];weighted=[]
        for mid in [4,5]:
            p=self.base['meshes'][mid]['primitives'][0];a=p['attributes'];pos=take(self.base,self.data,a['POSITION']);js=take(self.base,self.data,a['JOINTS_0']);wt=take(self.base,self.data,a['WEIGHTS_0'])
            ww=np.zeros((len(pos),len(self.joint_ids)))
            for i in range(4):np.add.at(ww,(np.arange(len(pos)),js[:,i]),wt[:,i])
            faces=take(self.base,self.data,p['indices']).reshape(-1,3)
            for frac in [(1,0,0),(0,1,0),(0,0,1),(1/3,1/3,1/3),(.5,.5,0),(0,.5,.5),(.5,0,.5)]:
                torso.append(np.einsum('ijk,j->ik',pos[faces],frac))
                weighted.append(np.einsum('ijk,j->ik',ww[faces],frac))
        self.tree=cKDTree(np.concatenate(torso));self.weights=np.concatenate(weighted)
    def output(self,key,shapes,path):
        g={'asset':{'version':'2.0','generator':'Putt Putt Give / wardrobe atelier','extras':{'baseSkin':'Boofio_Skinned.glb','sourceModel':self.base['asset']['extras'],'garment':key}},'scene':0,'scenes':[{'nodes':[0,1]}],'nodes':[],'skins':[],'meshes':[],'accessors':[],'bufferViews':[],'materials':[]};buf=bytearray()
        def blob(data,target=None):
            buf.extend(b'\0'*(-len(buf)%4));start=len(buf);buf.extend(data)
            v={'buffer':0,'byteOffset':start,'byteLength':len(data)}
            if target:v['target']=target
            g['bufferViews'].append(v);return len(g['bufferViews'])-1
        def acc(values,kind,comp,bounds=False):
            arr=np.ascontiguousarray(values,{5121:'uint8',5123:'<u2',5126:'<f4'}[comp])
            idx=blob(arr.tobytes(),34963 if kind=='SCALAR' else None if kind=='MAT4' else 34962)
            a={'bufferView':idx,'componentType':comp,'type':kind,'count':len(arr)}
            if bounds:a.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
            g['accessors'].append(a);return len(g['accessors'])-1
        g['samplers']=[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}]
        g['images']=[{'name':'Twill','bufferView':blob(cloth_texture()),'mimeType':'image/png'}];g['textures']=[{'source':0,'sampler':0}]
        g['nodes'].append({'name':key,'mesh':0,'skin':0})
        for joint in self.joint_ids:
            n=dict(self.base['nodes'][joint]);
            if 'children' in n:n['children']=[1+self.joint_ids.index(j) for j in n['children']]
            g['nodes'].append(n)
        g['skins']=[{'joints':list(range(1,1+len(self.joint_ids))),'skeleton':1,'inverseBindMatrices':acc(take(self.base,self.data,self.skin['inverseBindMatrices']),'MAT4',5126)}]
        prim=[]
        for m,v,n,uv,t,regions in shapes.joined():
            col,metal,rough=MATS[m];pbr={'baseColorFactor':linear(col),'metallicFactor':metal,'roughnessFactor':rough}
            if metal<.4:pbr['baseColorTexture']={'index':0}
            glmat={'name':m,'pbrMetallicRoughness':pbr,'doubleSided':True};mi=len(g['materials']);g['materials'].append(glmat)
            if key=='founding-buds':
                js=np.zeros((len(v),4),'uint8');js[:,0]=7;w=np.zeros((len(v),4));w[:,0]=1
            else:
                d,ix=self.tree.query(v,k=8);coef=1/(d*d+.006**2);coef/=coef.sum(1)[:,None]
                ww=np.einsum('ij,ijk->ik',coef,self.weights[ix])
                # Clean up upper sleeve influence across the arm/torso junction on both sides.
                # All circumferential vertices on a sleeve ring must track the same chain across the elbow.
                for side in [-1,1]:
                    mask=(regions=='sleeve')&(v[:,0]*side>0)
                    if not np.any(mask):continue
                    x=np.abs(v[mask,0])
                    def ramp(lo,hi):
                        q=np.clip((x-lo)/(hi-lo),0,1);return q*q*(3-2*q)
                    span=ramp(.125,.218);el=ramp(.25,.372);wr=.18*ramp(.41,.473)
                    curve=np.zeros((len(x),66));o=0 if side==1 else 17
                    curve[:,4]=(1-span)*.35;curve[:,20+o]=(1-span)*.65
                    curve[:,21+o]=span*(1-el);curve[:,22+o]=span*el*(1-wr);curve[:,23+o]=span*el*wr
                    ww[mask]=.95*curve+.05*ww[mask]
                js=np.argsort(-ww,axis=1,kind='stable')[:,:4];w=np.take_along_axis(ww,js,axis=1);w/=w.sum(1)[:,None]
            prim.append({'attributes':{'POSITION':acc(v,'VEC3',5126,True),'NORMAL':acc(n,'VEC3',5126),'TEXCOORD_0':acc(uv,'VEC2',5126),'JOINTS_0':acc(js,'VEC4',5121),'WEIGHTS_0':acc(w,'VEC4',5126)},'indices':acc(t.reshape(-1,1),'SCALAR',5123),'material':mi})
        g['meshes']=[{'name':key,'primitives':prim}]
        encode(g,buf,path)

TH=np.linspace(0,TAU,72,endpoint=False)
def embroider(sh,mat,x,y,s,surface,laurel=False):
    # Raised narrow satin-stitch thread forms the mark on the curved garment surface.
    def stroke(pts,rr=.0014):
        sh.tube(mat,[[x+a*s,y+b*s,surface(x+a*s,y+b*s)+.0027] for a,b in pts],rr,6)
    def leaf(base,tip,width):
        start=np.array(base);end=np.array(tip);dirn=end-start;perp=unit([-dirn[1],dirn[0]])*width
        boundary=[]
        for t in np.linspace(0,1,7):boundary.append(start+dirn*t+perp*np.sin(t*np.pi)**.87)
        for t in np.linspace(1,0,7)[1:-1]:boundary.append(start+dirn*t-perp*np.sin(t*np.pi)**.87)
        cx,cy=(start+end)*.5;verts=[[x+cx*s,y+cy*s,surface(x+cx*s,y+cy*s)+.0034]]
        for a,b in boundary:verts.append([x+a*s,y+b*s,surface(x+a*s,y+b*s)+.0028])
        count=len(boundary);sh.add(mat,verts,[(0,1+(k+1)%count,1+k) for k in range(count)])
        stroke([base,tip],.00055)
    if laurel:
        for sign in [-1,1]:
            arc=[(sign*a,b) for a,b in [(0,0),(.31,.09),(.55,.25),(.67,.49),(.7,.70),(.63,.87)]]
            stroke(arc,.00155)
            for i in range(1,5):
                a,b=arc[i];leaf((a,b),(a+sign*.25,b+.14),.075);leaf((a,b),(a-sign*.095,b+.24),.057)
    else:
        stroke([(0,0),(0,.23),(.30,.6)],.0014)
        leaf((0,.16),(-.45,.80),.13);leaf((.015,.2),(.55,.82),.15)

def make_cap():
    sh=Shapes()
    def crown(theta,t):
        # t=0 at the sweatband, t=1 at the crown button. The brim tips up over the eyes.
        base=1.162+.080*np.cos(theta);ang=t*math.pi*.5;rad=np.cos(ang)**.84
        return np.array([.263*rad*np.sin(theta),base+(1.463-base)*np.sin(ang),-.012+.025*t+.270*rad*np.cos(theta)])
    def cap_front(x,y):
        from scipy.optimize import least_squares
        f=lambda q:(crown(q[0],q[1])[:2]-[x,y])
        theta,t=least_squares(f,[x*4,.35],bounds=([-1.4,0],[1.4,.97])).x
        return crown(theta,t)[2]
    # Separate cream front panel and green back panel, fitted to the same crown and tilt.
    for j in range(6):
        a0=j*TAU/6-TAU/6;a1=a0+TAU/6
        mat='canvas' if j in (0,1) else 'pine'
        vx=[];tt=[];uv=[];na,nt=16,20
        for it,t in enumerate(np.linspace(0,.997,nt+1)):
            for k,a in enumerate(np.linspace(a0,a1,na+1)):
                vx.append(crown(a,t));uv.append([k/na*2,it/nt*2.5])
        for it in range(nt):
            for k in range(na):
                a=it*(na+1)+k;b=a+1;c=b+na+1;d=a+na+1;tt.extend([(a,b,c),(a,c,d)])
        sh.add(mat,vx,tt,uv)
        for delta in [-.014,.014]:
            pts=[]
            for t in np.linspace(.03,.97,29):
                pt=crown(a0+delta,t);rad=unit([pt[0],max(0,pt[1]-1.22),pt[2]]);pts.append(pt+.0014*rad)
            sh.tube('cream-thread' if mat=='canvas' else 'jade-thread',pts,.00068,5)
        mid=.5*(a0+a1);center=crown(mid,.51);dtheta=unit(crown(mid+.003,.51)-crown(mid-.003,.51));dt=unit(crown(mid,.514)-crown(mid,.506));n=unit(np.cross(dtheta,dt))
        sh.tube('brass-shadow',[center+n*.0014+.005*(dtheta*np.cos(a)+dt*np.sin(a)) for a in np.linspace(0,TAU,14,endpoint=False)],.00115,6,True)
    sh.oval('pine',[0,1.463,.013],[.020,.009,.02])
    sh.tube('pine-dark',[crown(a,.004) for a in TH],.004,6,True)
    # A broad curved baseball bill with a genuine double-sided solid edge and three rows of topstitch.
    def bill(a,t):
        angle=a*1.20;root=crown(angle,0);middle=np.maximum(0,np.cos(a*math.pi*.5))**.85
        x=root[0]*(1+.065*t)
        z=root[2]-.011*(1-t)+(.014+.102*middle)*t
        y=root[1]+.002-.016*t+.007*t*t-.009*t*(1-middle)
        return np.array([x,y,z])
    nx,ny=42,8;rows=[]
    for h in [0,-.005]:
        base=[]
        for t in np.linspace(0,1,ny+1):
            for a in np.linspace(-1,1,nx+1):base.append(bill(a,t)+[0,h,0])
        tri=[]
        for j in range(ny):
            for k in range(nx):
                a=j*(nx+1)+k;b=a+1;c=b+nx+1;d=a+nx+1
                tri.extend([(a,d,c),(a,c,b)] if h==0 else [(a,b,c),(a,c,d)])
        sh.add('pine' if h==0 else 'pine-dark',base,tri)
    for level in [.62,.76,.91]:
        sh.tube('jade-thread',[bill(a,level)+[0,.0013,0] for a in np.linspace(-.985,.985,64)],.00087,6)
    sh.tube('pine-dark',[bill(a,1)+[0,-.0024,0] for a in np.linspace(-1,1,64)],.0037,7)
    embroider(sh,'pine-dark',0,1.274,.094,cap_front)
    return sh

H=np.array([.454,.466,.489,.515,.55,.592,.631,.674,.71,.746,.779,.81,.837,.856,.877,.903])
RX=np.array([.217,.227,.233,.241,.242,.246,.25,.246,.239,.227,.218,.208,.188,.165,.144,.112])
CZ=np.array([.022,.026,.032,.036,.040,.045,.048,.047,.047,.045,.041,.032,.017,.009,-.005,-.009])
RZ=np.array([.171,.177,.184,.19,.198,.201,.2,.194,.185,.181,.173,.162,.15,.145,.131,.112])
RADII=[PchipInterpolator(H,k,extrapolate=False) for k in (RX,CZ,RZ)]
def garment(gold):
    sh=Shapes();main='gold-satin' if gold else 'haze';dark='gold-shadow' if gold else 'haze-shadow';accent='gold-piping' if gold else 'haze-piping';trim='collar' if gold else 'haze-shadow'
    def body(th,y,extra=0):
        rx,cz,rz=[float(k(np.clip(y,H[0],H[-1]))) for k in RADII]
        # Shallow shell compression at the gathered waist and diagonal drape on the flanks.
        fold=(.002+.0037*np.exp(-((y-.542)/.057)**2))*np.sin(9*th+8*y)+.0026*np.sin(14*th-12*y)*np.sin(th)**2
        fold*=np.clip((y-.478)/.045,0,1)*np.clip((.872-y)/.040,0,1)
        tuck=.0035*np.sin(17*th+1.55)*np.exp(-((y-.512)/.023)**2)
        return np.array([(rx+fold+tuck+extra)*np.sin(th),y,cz+(rz+fold+tuck+extra)*np.cos(th)])
    def front(x,y):
        rx=float(RADII[0](np.clip(y,H[0],H[-1])))
        th=np.arcsin(np.clip(x/rx,-.99,.99))
        for _ in range(4):
            pos=body(th,y); d=(body(th+.001,y)-body(th-.001,y))/.002
            if abs(d[0])>.01:th-=np.clip((pos[0]-x)/d[0],-.05,.05)
        return body(th,y)[2]
    def frontcurve(x,y,depth=.002):return [x,y,front(x,y)+depth]
    def line(xys,ma,r=.003,offset=.002):sh.tube(ma,[frontcurve(x,y,offset) for x,y in xys],r,7)
    def ring(y,extra=0):return [body(t,y,extra) for t in TH]
    sh.rings(main,[ring(y) for y in np.unique(np.r_[H,np.linspace(.454,.903,32)])],[0,0,1])
    # Waistband. Piping and broken highlights let the real silhouette catch the key light.
    for low,hi,ma in ([(.454,.49,trim),(.460,.466,'cream-thread'),(.472,.478,'gold-piping')] if gold else [(.454,.492,trim),(.487,.492,accent)]):
        sh.rings(ma,[ring(y,.0033 if ma==trim else .00515) for y in np.linspace(low,hi,4)],[0,0,1])
    # Each sleeve is fitted from its shoulder cap through the forearm to glove cuff.
    for sign in [-1,1]:
        sh.region="sleeve"
        def sleeve(x,a,extr=0):
            k=np.array([.134,.151,.172,.196,.222,.257,.289,.315,.353,.39,.418,.436,.452,.46])
            ry=np.interp(x,k,[.053,.075,.087,.089,.093,.089,.081,.077,.074,.066,.061,.057,.05,.047])
            rz=np.interp(x,k,[.08,.109,.13,.129,.128,.113,.10,.091,.087,.078,.069,.066,.060,.055])
            cy=np.interp(x,k,[.807,.806,.807,.804,.802,.802,.801,.803,.806,.808,.809,.808,.809,.81])
            cz=np.interp(x,k,[.015,.011,.011,.010,.009,.005,.005,.005,.004,.003,.000,.000,-.003,-.005])
            creases=.0053*np.sin(99*x+5*a)*np.sin(a+1.3)**2*np.sin(np.clip((x-.163)/.29,0,1)*np.pi)
            return np.array([sign*x,cy+(ry+creases+extr)*np.cos(a),cz+(rz+creases+extr)*np.sin(a)])
        sh.rings(main,[[sleeve(x,a) for a in TH] for x in np.linspace(.134,.46,38)],[0,1,0])
        strips=[(.427,.461,trim),(.437,.443,'cream-thread'),(.448,.453,'gold-piping')] if gold else [(.427,.461,trim),(.425,.43,accent)]
        for x0,x1,m in strips:sh.rings(m,[[sleeve(x,a,.002+(.001 if m!=trim else 0)) for a in TH] for x in np.linspace(x0,x1,3)],[0,1,0])
        for k in range(4):
            x=.430+k*.008
            sh.tube(trim,[sleeve(x,a,.0027) for a in TH],.0006,5,True)
        for a in [.57,3.7]:
            sh.tube(accent,[sleeve(x,a+.16*math.sin(x*12),.0014) for x in np.linspace(.198,.425,29)],.00155,6)
        sh.region='body'
        # Raglan seams curve around the shoulder and continue down the upper sleeve.
        for side_th in [.48,2.67]:
            ths=np.linspace(side_th,1.56,20)
            pts=[body(sign*t,y,.003) for t,y in zip(ths,np.linspace(.872,.784,20))]
            sh.tube(accent,pts,.0023,6)
    # Raised two-sided collar or a collapsed fabric hood with a soft corded opening.
    if gold:
        for lo,hi,ma in [(.842,.918,'collar'),(.889,.901,'cream-thread'),(.905,.916,'gold-piping')]:
            gg=[]
            for k in np.linspace(0,1,5):
                row=[]
                for a in TH:
                    y=lo+(hi-lo)*k-.072*np.exp(-(np.arctan2(np.sin(a),np.cos(a))/.46)**2)*(np.clip((lo+(hi-lo)*k-.842)/.076,0,1))
                    row.append(np.array([(.143-.019*k)*np.sin(a),y,(-.006)+(.134-.017*k)*np.cos(a)]))
                gg.append(row)
            sh.rings(ma,gg,[0,0,1])
    else:
        # Back hood bag, inner teal lining, and bound rolled edge tracing the neck.
        def hood(a,t):
            rear=(1-np.cos(a))/2
            rx=.147+.067*np.sin(t*np.pi)+.023*rear
            rz=.133+.105*rear*np.sin(t*np.pi)+.01*np.sin(t*np.pi)
            y=.868+.035*np.cos(np.pi*t)-(.15*rear+.034)*np.sin(t*np.pi)**1.13-.045*np.cos(a)**8*(1-rear)
            return np.array([rx*np.sin(a),y,-.012+rz*np.cos(a)])
        sh.rings('haze-shadow',[[hood(a,t) for a in TH] for t in np.linspace(0,.56,12)],[0,0,1])
        sh.rings('haze',[[hood(a,t) for a in TH] for t in np.linspace(.55,1,11)],[0,0,1])
        sh.tube('haze-piping',[hood(a,.105) for a in TH],.0065,9,True)
        sh.tube('teal-lining',[hood(a,.04) for a in TH],.006,8,True)
    if gold:
        for sign in [-1,1]:
            contours=[];tri=[]
            for j,h in enumerate(np.linspace(0,1,22)):
                x=sign*(.008+.114*h);y=.796+.061*h+.016*h*h
                for off in [-.0095,.0095]:contours.append(frontcurve(x,y+off,.0052))
                if j:
                    a=2*(j-1);tri.extend([(a,a+1,a+3),(a,a+3,a+2)])
            sh.add('collar',contours,tri)
            for off in [-.007,.0048]:
                line([(sign*(.008+.114*h),.796+.061*h+.016*h*h+off) for h in np.linspace(0,1,22)],'cream-thread',.00145,.0061)
    # Broad zipper tape, staggered metal teeth, slider and open central pull.
    ytop=.847 if gold else .852
    for x,ma,r in [(0,'brass-shadow',.0065),(-.008,accent,.0028),(.008,accent,.0028)]:
        line([(x,y) for y in np.linspace(.455,ytop,48)],ma,r,.004)
    for i,y in enumerate(np.arange(.459,ytop,.0087)):
        for s in [-1,1]:
            dy=.002 if s>0 else 0;line([(s*.001,y+dy),(s*.0047,y+dy+.0009)],'brass',.00155,.0091)
    line([(0,.816),(0,.837)],'brass',.005,.010)
    sh.tube('brass',[frontcurve(x,.809+y,.012) for x,y in [(0,.021),(-.006,.014),(-.005,0),(0,-.001),(.005,0),(.006,.015),(0,.021)]],.0018,6)
    # Slanted pocket welts, facing and bartacks either side of the zipper.
    for s in [-1,1]:
        path=[(.130,.497),(.133,.512),(.150,.543),(.165,.571),(.169,.579)]
        for off,ma,r in [(0,trim,.006),(.005,accent,.0018)]:
            line([(s*(x+off),y) for x,y in path],ma,r,.0039)
        if not gold:
            x=.087*s
            sh.oval('brass',frontcurve(x,.839,.006),[.0064,.0064,.0028])
            cord=[(x,.838),(x+.004*s,.821),(x+.002*s,.8),(x+.006*s,.777),(x+.008*s,.767)]
            line(cord,'cream-thread',.0024,.010);line(cord[-2:],'brass',.0028,.010)
    embroider(sh,'collar' if gold else 'cream-thread',.090,.721,.046,front,gold)
    if not gold:
        # Small embroidered seed dashes. Use a stable pattern with ample empty cloth between clusters.
        rng=np.random.default_rng(4217)
        for _ in range(40):
            x=rng.uniform(-.159,.159);y=rng.uniform(.55,.78)
            if abs(x)<.022 or (x>.045 and y>.68) or (abs(x)>.12 and y<.59):continue
            line([(x,y),(x+.0018,y+.0023)],'haze-piping',.00073,.0016)
    return sh

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('avatar',type=Path);parser.add_argument('output',type=Path);args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    writer=Writer(args.avatar)
    for key,shapes in [('founding-buds',make_cap()),('purple-haze',garment(False)),('acapulco-gold',garment(True))]:
        writer.output(key,shapes,args.output/(key+'.glb'));print(key)
if __name__=='__main__':main()
