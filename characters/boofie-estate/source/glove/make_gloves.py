"""Build weighted, tailored cream leather gloves around the live golf grip."""
import io, math, json, struct
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter
from PIL import Image
from glove_math import HERE, rig, rest, parents, poses, fk, palette, grip, norm

pose=poses['driver'][0]
world=fk(pose['joints']); M=palette(pose['joints'])
lead,trail=grip(pose,'driver')
A=norm(trail-lead)
parts=[]
materials=[
 ('Boofie • pearl cabretta', [.84,.785,.67,1],.75),
 ('Boofie • rolled ivory welt',[.82,.76,.645,1],.70),
 ('Boofie • inset seam',[.535,.452,.345,1],.89),
 ('Boofie • silk lockstitch',[.865,.792,.642,1],.90),
]
def mode_weights(*pairs):
    return {j:v for j,v in pairs if v>1e-9}
def blend(sections,weights):
    out={}
    for (a,wa),(b,wb) in zip(sections,sections[1:]):
        if a<=weights<=b:
            s=(weights-a)/(b-a)
            for k in set(wa)|set(wb):
                out[k]=wa.get(k,0)*(1-s)+wb.get(k,0)*s
            return {k:v for k,v in out.items() if v>1e-9}
    return sections[-1][1]
def bcurve(t, knots):
    return PchipInterpolator(np.linspace(0,1,len(knots)),np.asarray(knots),axis=0)(t)
def tube(name,mat,centres,ex,ey,rx,ry,weights,segments=24,exponent=.93):
    count=len(centres)
    angles=np.arange(segments+1)*np.pi*2/segments
    cs=np.sign(np.cos(angles))*np.abs(np.cos(angles))**exponent
    sn=np.sign(np.sin(angles))*np.abs(np.sin(angles))**exponent
    C=np.asarray(centres); X=np.asarray(ex);Y=np.asarray(ey)
    rx=np.broadcast_to(rx,(count,));ry=np.broadcast_to(ry,(count,))
    rings=C[:,None,:]+X[:,None,:]*cs[None,:,None]*rx[:,None,None]+Y[:,None,:]*sn[None,:,None]*ry[:,None,None]
    pts=rings.reshape(-1,3)
    # Two triangle fans close the cut ends. Their tiny radii round finger caps.
    pts=np.vstack([pts,C[0],C[-1]])
    ids=[];ls=segments+1
    for k in range(count-1):
        for j in range(segments):
            a=k*ls+j
            ids.extend(((a,a+1,a+ls),(a+ls,a+1,a+ls+1)))
    for j in range(segments):
        ids.extend(((len(pts)-2,j+1,j),(len(pts)-1,(count-1)*ls+j,(count-1)*ls+j+1)))
    ids=np.asarray(ids,dtype=np.int32)
    # Orient by the differential of the middle band against its outward radial.
    k=count//2
    tri=ids[min(k,count-2)*segments*2]
    if np.dot(np.cross(pts[tri[1]]-pts[tri[0]],pts[tri[2]]-pts[tri[0]]), rings[k,0]-C[k])<0:
        ids=ids[:,[0,2,1]]
    # Shape the back of the hand around the fitted grip. Contact pads and the
    # wrist entry keep their exact original coordinates. The same construction
    # is applied to the seam tubes before normals and inverse skinning.
    origin=lead if name.startswith('L_') else trail
    wrist=world[23 if name.startswith('L_') else 40,:3,3]
    delta=pts-origin
    radial=delta-(delta@A)[:,None]*A
    radius=np.linalg.norm(radial,axis=1)
    def eased(x,lo,hi):
        t=np.clip((x-lo)/(hi-lo),0.,1.)
        return t*t*(3-2*t)
    dorsal=eased(radius,.029,.092)*eased(np.linalg.norm(pts-wrist,axis=1),.039,.083)
    pts=pts-radial*(.16*dorsal[:,None])
    normal=np.zeros_like(pts)
    fn=np.cross(pts[ids[:,1]]-pts[ids[:,0]],pts[ids[:,2]]-pts[ids[:,0]])
    for i in range(3):np.add.at(normal,ids[:,i],fn)
    for k in range(count):
        a=k*ls;b=a+segments
        normal[a]=normal[b]=normal[a]+normal[b]
    normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-13)
    wdict=[row for row in weights for _ in angles]+[weights[0],weights[-1]]
    js=np.zeros((len(pts),4),'uint8'); wts=np.zeros((len(pts),4))
    for vi,wd in enumerate(wdict):
        for s,(j,v) in enumerate(wd.items()):
            js[vi,s]=j; wts[vi,s]=v
    wts/=np.sum(wts,axis=1)[:,None]
    # Inverse skin from a hand sculpture posed directly around the actual shaft.
    mix=np.einsum('ijkl,ij->ikl',M[js],wts)
    rot=mix[:,:3,:3]; trans=mix[:,:3,3]
    bindPos=np.linalg.solve(rot,(pts-trans)[:,:,None])[:,:,0]
    bindN=np.linalg.solve(rot,normal[:,:,None])[:,:,0]
    bindN/=np.maximum(np.linalg.norm(bindN,axis=1)[:,None],1e-12)
    uv=np.array([(j/segments,k/max(count-1,1)) for k in range(count) for j in range(segments+1)]+[(.5,0),(.5,1)])
    parts.append(dict(name=name,material=mat,xyz=bindPos,n=bindN,uv=uv,joints=js,weights=wts,indices=ids,posed=pts))
    return rings

def axis_frames(C,hint):
    tangent=np.array([norm(v) for v in np.gradient(C,axis=0)])
    x=np.array([norm(hint-u*(hint@u)) for u in tangent])
    y=np.cross(tangent,x)
    return x,y

def fine_tube(name,mat,C,r,w,reference,seg=8):
    if len(C)<3:return
    C=np.asarray(C)
    x,y=axis_frames(C,reference)
    tube(name,mat,C,x,y,r,r,w,seg)

def hand(side,off,S):
    prefix='L_' if side==1 else 'R_'
    wrist=world[23+off,:3,3]
    R=norm(wrist-S-A*((wrist-S)@A))
    H=-side*norm(np.cross(A,R))
    handj=23+off; fore=22+off
    wHand={handj:1.}
    wristAxis=world[handj,:3,:3]@np.array([side,0,0.])
    # Smoothly fan out from the circular cuff into a flatter palm.
    t=np.linspace(0,1,23)
    C=bcurve(t,[wrist+wristAxis*.001, wrist+wristAxis*.030,
               S+A*(-.048)+R*.113+H*.020, S+A*(-.019)+R*.075+H*.038,
               S+A*.000+R*.044+H*.049, S+A*.004+R*.033+H*.043])
    X,Y=axis_frames(C,A)
    ax=bcurve(t,[.046,.053,.058,.068,.069,.050])
    ay=bcurve(t,[.043,.047,.047,.043,.031,.024])
    ws=[mode_weights((handj,1-.12*max(0,1-p/.24)),(fore,.12*max(0,1-p/.24))) for p in t]
    palm=tube(prefix+'palm',0,C,X,Y,ax,ay,ws,44,.83)
    # Welt is continuous around the wrist, rounded at both open edges.
    wc=np.linspace(-.012,.019,13); CC=wrist+wc[:,None]*wristAxis
    xx=norm(A-wristAxis*(A@wristAxis)); yy=norm(np.cross(wristAxis,xx))
    wr=bcurve(np.linspace(0,1,len(wc)),[.050,.057,.061,.062,.058,.052])
    cw=[{handj:.86+.1*i/(len(wc)-1),fore:.14-.1*i/(len(wc)-1)} for i in range(len(wc))]
    cuff=tube(prefix+'turnback',1,CC,[xx]*len(CC),[yy]*len(CC),wr,wr*.92,cw,48)
    fine_tube(prefix+'welt_seam',2,list(cuff[-3,:-1])+[cuff[-3,0],cuff[-3,1]],.0011,
        [cw[-3]]*50,wristAxis)
    # Curved piping follows the actual outside edge of the fitted palm.
    for col,num in [(9,'radial'),(32,'ulnar')]:
        seam=palm[5:19,col]
        fine_tube(prefix+num+'_palm_seam',2,seam,.0013,ws[5:19],A,8)
        for s in range(1,len(seam)-2,3):
            k=col+1
            st=list(palm[5+s:5+s+3,k])
            fine_tube(prefix+num+'_stitch_'+str(s),3,st,.00065,ws[5+s:5+s+3],A,7)
    # Palm carries the root of every finger. Each chain has overlapping envelopes
    # across its MCP and PIP joint; the rounded ended distal pad uses the last joint.
    for i,(nm,mcp,pip,station,size) in enumerate([
        ('pinky',28,29,-.045,.81),('ring',26,27,-.017,.96),
        ('middle',24,25,.013,1.0),('index',32,33,.045,.95)]):
        major=mcp+off; distal=pip+off
        n=31
        t=np.linspace(0,1,n)
        # Positioned around the shaft, with proximal phalanges staggered diagonally.
        rootShift=.010*(i-1.5)
        radR=np.array([.069,.060,.044,.022,-.003,-.021,-.027,-.022,-.015])+rootShift*np.array([1,.8,.4,0,0,0,0,0,0])
        radH=np.array([.047,.059,.061,.052,.042,.029,.013,-.003,-.014])
        axl=np.array([-.015,-.01,-.004,0,.002,.001,-.001,-.004,-.006])+station
        kn=S+axl[:,None]*A+radR[:,None]*R+radH[:,None]*H
        C=bcurve(t,kn)
        X,Y=axis_frames(C,A)
        rx=bcurve(t,np.array([.014,.019,.0195,.017,.0177,.016,.015,.012,.0015])*size)
        ry=bcurve(t,np.array([.013,.023,.024,.018,.0195,.0177,.016,.012,.0015])*size)
        fw=[blend([(0,mode_weights((handj,.66),(major,.34))),
                  (.18,mode_weights((handj,.08),(major,.92))),
                  (.36,{major:1.}),(.56,mode_weights((major,.5),(distal,.5))),
                  (.72,{distal:1.}),(1,{distal:1.})],float(x)) for x in t]
        rings=tube(prefix+nm,0,C,X,Y,rx,ry,fw,28,.88)
        # Short, interrupted piping on the dorsal face. Leave the contact pads smooth.
        for k in (7,16):
            outward=rings[k]-S
            align=outward@H
            q=int(np.argmax(align[:-1]));idx=[(q+d)%28 for d in range(-4,5)]
            seam=rings[k,idx]
            fine_tube(prefix+nm+'_crease_'+str(k),2,seam,.0008,[fw[k]]*len(idx),norm(C[k+1]-C[k-1]))
    # A gloved dorsal metacarpal sheet joins the four knuckle roots into a
    # single hand, leaving the curled fingertips individually articulated.
    t=np.linspace(0,1,34)
    along=bcurve(t,[-.062,-.047,-.022,.005,.028,.048,.063])
    xrad=bcurve(t,[.001,.012,.021,.023,.022,.013,.001])
    yrad=bcurve(t,[.001,.010,.016,.018,.016,.009,.001])
    C=S+along[:,None]*A+(.058+.009*t)[:,None]*R+(.054+.005*np.sin(t*np.pi))[:,None]*H
    finger_j=[28+off,26+off,24+off,32+off]
    fw=[]
    for q in t:
        index=min(2,int(q*3));u=q*3-index
        fw.append(mode_weights((handj,.49),(finger_j[index],.51*(1-u)),(finger_j[index+1],.51*u)))
    tube(prefix+'knuckle_saddle',0,C,np.tile(R,(len(t),1)),np.tile(H,(len(t),1)),xrad,yrad,fw,24)
    # The opponens pad grows from the side of the hand. It arcs down the grip
    # against the fingers and finishes with the thumb pointing along the shaft.
    t=np.linspace(0,1,31)
    coords=np.array([[-.06,.124,-.006],[-.043,.115,-.014],[-.020,.100,-.029],
        [-.002,.077,-.040],[.017,.058,-.037],[.029,.039,-.031],
        [.039,.021,-.026],[.048,.011,-.023],[.054,.007,-.022]])
    C=bcurve(t,S+coords[:,0,None]*A+coords[:,1,None]*R+coords[:,2,None]*H)
    X,Y=axis_frames(C,H)
    rx=bcurve(t,[.017,.028,.031,.027,.024,.022,.020,.015,.0015])
    ry=bcurve(t,[.018,.028,.030,.027,.023,.018,.017,.013,.0015])
    fw=[blend([(0,mode_weights((handj,.84),(30+off,.16))),(.30,mode_weights((handj,.26),(30+off,.74))),
                (.43,{30+off:1.}),(.68,mode_weights((30+off,.30),(31+off,.70))),
                (.84,{31+off:1.}),(1,{31+off:1.})],float(q)) for q in t]
    thumb=tube(prefix+'thumb',0,C,X,Y,rx,ry,fw,30)
    seam=thumb[5:19,21];fine_tube(prefix+'thumb_gusset',2,seam,.0012,fw[5:19],A)

hand(1,0,lead);hand(-1,17,trail)

def create_texture():
    rng=np.random.default_rng(2168)
    noise=rng.normal(size=(192,192))
    cells=(gaussian_filter(noise,.5,mode='wrap')*.016+gaussian_filter(noise,2.8,mode='wrap')*.05)
    pores=np.maximum(0,-1.35-noise)*.026
    arr=np.uint8(np.clip((.98+cells-pores)*255,0,255))
    im=Image.fromarray(np.repeat(arr[:,:,None],3,2))
    b=io.BytesIO();im.save(b,format='PNG',optimize=True);return b.getvalue()

def export():
    data=bytearray();views=[];acc=[]
    def view(buf,target=None):
        while len(data)%4:data.append(0)
        at=len(data);data.extend(buf)
        desc={'buffer':0,'byteOffset':at,'byteLength':len(buf)}
        if target:desc['target']=target
        views.append(desc);return len(views)-1
    def add(a,t,dtype,code,target=None,bounds=False):
        a=np.ascontiguousarray(a,dtype=dtype)
        d={'bufferView':view(a.tobytes(),target),'componentType':code,'count':len(a),'type':t}
        if bounds:d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        acc.append(d);return len(acc)-1
    ibm=np.tile(np.eye(4),(len(rig),1,1));ibm[:,:3,3]=-rest
    inv=add(ibm.transpose(0,2,1),'MAT4','<f4',5126)
    ms=[]
    for i,(name,rgba,rough) in enumerate(materials):
        pbr={'baseColorFactor':rgba,'roughnessFactor':rough,'metallicFactor':0}
        if i==0:pbr['baseColorTexture']={'index':0}
        ms.append({'name':name,'pbrMetallicRoughness':pbr})
    prim=[]
    for mat in range(len(materials)):
        ps=[p for p in parts if p['material']==mat]
        def stack(k):return np.concatenate([p[k] for p in ps])
        attrs={name:add(stack(key),t,dtype,code,34962,name=='POSITION') for name,key,t,dtype,code in
            [('POSITION','xyz','VEC3','<f4',5126),('NORMAL','n','VEC3','<f4',5126),('TEXCOORD_0','uv','VEC2','<f4',5126),
             ('JOINTS_0','joints','VEC4','u1',5121),('WEIGHTS_0','weights','VEC4','<f4',5126)]}
        idx=[];ranges={};offset=0
        for p in ps:
            idx.append(p['indices'].ravel()+offset)
            ranges[p['name']]=[offset,len(p['xyz'])]
            offset+=len(p['xyz'])
        index=add(np.concatenate(idx),'SCALAR','<u4',5125,34963)
        prim.append({'attributes':attrs,'indices':index,'material':mat,'extras':{'pieceVertexRanges':ranges}})
    image=view(create_texture())
    nodes=[]
    for i,j in enumerate(rig):
        n={'name':j['name'],'translation':(rest[i]-(rest[parents[i]] if parents[i]>=0 else 0)).tolist()}
        ch=[k for k,p in enumerate(parents) if p==i]
        if ch:n['children']=ch
        nodes.append(n)
    nodes.append({'name':'Boofie fitted golf gloves','mesh':0,'skin':0})
    d={'asset':{'version':'2.0','generator':'Boofie fitted glove workshop'},'scene':0,'scenes':[{'nodes':[0,len(rig)]}],
        'nodes':nodes,'skins':[{'name':'Boofie golf hand skin','joints':list(range(len(rig))),'skeleton':0,'inverseBindMatrices':inv}],
        'meshes':[{'name':'Boofie fitted golf gloves','primitives':prim}], 'materials':ms,'images':[{'bufferView':image,'mimeType':'image/png','name':'Supple leather grain'}],
        'textures':[{'source':0}],'bufferViews':views,'accessors':acc,'buffers':[{'byteLength':len(data)}]}
    js=json.dumps(d,separators=(',',':')).encode();js+=b' '*((-len(js))%4);data+=b'\0'*((-len(data))%4)
    outfile=HERE/'hands.glb'
    outfile.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(data))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(data),b'BIN\0')+data)
    print(outfile,len(data),sum(len(p['xyz']) for p in parts),sum(len(p['indices']) for p in parts))
if __name__=='__main__':export()
