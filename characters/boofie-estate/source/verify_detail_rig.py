"""Measure the rig from the shipped GLBs. Run with --help for the optional baseline."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation
from geometry import read_glb,array
from check_actor import check

def signature(g,b,clip):
    """Compare named channels in the original golfer and all of its equipment."""
    digest=hashlib.sha256()
    for channel in clip['channels']:
        node=g['nodes'][channel['target']['node']]
        if node.get('extras',{}).get('boofioDetail'):continue
        digest.update(node['name'].encode());digest.update(channel['target']['path'].encode())
        sampler=clip['samplers'][channel['sampler']]
        for key in ['input','output']:digest.update(array(g,b,sampler[key]).tobytes())
    return digest.hexdigest()

class Pose:
    def __init__(self,g,b):
        sk=g['skins'][0];self.g=g;self.b=b;self.nodes=sk['joints']
        self.parents={c:p for p,n in enumerate(g['nodes']) for c in n.get('children',[])}
        self.bind=array(g,b,sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
        self.byname={g['nodes'][n]['name']:i for i,n in enumerate(self.nodes)}
        self.at={p['material']:p['attributes'] for m in g['meshes'] for p in m['primitives'] if 'JOINTS_0' in p['attributes']}
        self.landmarks=sk['extras']['eyelidLandmarks']
    def palette(self,clip,t):
        g,b=self.g,self.b
        T={n:np.asarray(g['nodes'][n].get('translation',[0,0,0])) for n in self.nodes}
        Q={n:np.asarray(g['nodes'][n].get('rotation',[0,0,0,1])) for n in self.nodes}
        for c in clip['channels']:
            n=c['target']['node'];kind=c['target']['path']
            if n not in Q or kind not in ('translation','rotation'):continue
            s=clip['samplers'][c['sampler']];times=array(g,b,s['input']).flatten()
            data=array(g,b,s['output']);i=np.searchsorted(times,t,side='right')-1
            i=np.clip(i,0,len(times)-2);j=i+1;f=np.clip((t-times[i])/(times[j]-times[i]),0.,1.)
            a=data[i];d=data[j]
            if kind=='rotation' and np.dot(a,d)<0:d=-d
            v=a*(1-f)+d*f
            if kind=='rotation':Q[n]=v/np.linalg.norm(v)
            else:T[n]=v
        glob={}
        for n in self.nodes:
            matrix=np.eye(4);matrix[:3,:3]=Rotation.from_quat(Q[n]).as_matrix();matrix[:3,3]=T[n]
            glob[n]=glob[self.parents[n]]@matrix if n in self.parents else matrix
        head=np.linalg.inv(glob[self.nodes[self.byname['head_aimcont_06']]])
        return np.stack([head@glob[n]@self.bind[i] for i,n in enumerate(self.nodes)])
    def gaps(self,pal):
        result={}
        for side,features in self.landmarks.items():
            edges={}
            for kind,detail in features.items():
                attr=self.at[detail['material']];ix=np.array(detail['vertices'])
                p=array(self.g,self.b,attr['POSITION'])[ix];j=array(self.g,self.b,attr['JOINTS_0'])[ix]
                w=array(self.g,self.b,attr['WEIGHTS_0'])[ix]
                weighted=(pal[j]*w[:,:,None,None]).sum(axis=1)
                edges[kind]=np.einsum('nij,nj->ni',weighted[:,:3,:],np.column_stack((p,np.ones(len(p)))))
            result[side]=edges['lower']-edges['upper']
        return result

def verify(runtime,standalone,baseline=None):
    _,rr=check(runtime);sg,sr=check(standalone)
    rg,raw_runtime=read_glb(runtime)
    g,b=read_glb(standalone);skin=g['skins'][0];iks=skin['joints'];base=skin['extras']['baseJointCount']
    names=[g['nodes'][n]['name'] for n in iks]
    assert len(iks)==rr['skinJoints']==sr['skinJoints']
    assert names==[rg['nodes'][n]['name'] for n in rg['skins'][0]['joints']]
    helpers=set(iks[base:])
    support={n:0 for n in names[base:]}
    dynamic=set()
    for m in rg['meshes']:
        for p in m['primitives']:
            at=p['attributes']
            if 'JOINTS_0' not in at:continue
            rb=raw_runtime
            j=array(rg,rb,at['JOINTS_0']);w=array(rg,rb,at['WEIGHTS_0'])
            used,counts=np.unique(j[w>.001],return_counts=True)
            for i,c in zip(used,counts):
                if i>=base:support[names[i]]+=int(c)
            role=rg['materials'][p['material']]['extras']['wardrobeRole']
            if role=='glove':assert np.max(j[w>.000001])<base,'A cosmetic arm helper was assigned to a glove'
    for clip in g['animations']:
        for c in clip['channels']:
            n=c['target']['node']
            if n not in helpers:continue
            field=clip['samplers'][c['sampler']]['output'];rows=array(g,b,field)
            if np.ptp(rows,axis=0).max()>1e-5:dynamic.add(n)
    assert helpers==dynamic,'Dead animation channels: '+str([g['nodes'][n]['name'] for n in helpers-dynamic])
    assert min(support.values())>0
    pose=Pose(g,b);idle=next(c for c in g['animations'] if c['name']=='Idle')
    opened=pose.gaps(pose.palette(idle,0))
    closure={}
    for side,v in opened.items():
        look=v/np.maximum(1e-10,np.linalg.norm(v,axis=1))[:,None]
        results=[]
        for t in np.arange(2.60,2.81,1/120):
            d=pose.gaps(pose.palette(idle,t))[side]
            remaining=(d*look).sum(1)
            results.append((float(np.quantile(remaining,.9)),float(np.median(remaining)),float(t)))
        q90,med,t=min(results)
        closure[side]={'openMedianMm':round(float(np.median(np.linalg.norm(v,axis=1))*1000),2),'atPeakSeconds':round(t,4),
          'closedMedianSignedMm':round(med*1000,2),'closed90thSignedMm':round(q90*1000,2)}
        assert q90<.004, ('Incomplete eyelid closure',side,closure[side])
    result={'runtimeJoints':rr['skinJoints'],'originalGolfJoints':base,'activeWeightedHelperCount':len(support),
       'animatedHelpers':len(dynamic),'minimumVerticesOnAnyHelper':min(support.values()),'supportPerHelper':support,
       'blink':closure, 'allGloveVerticesRemainOnOriginalRig':True,'poseMatrixBytes':len(iks)*64,
       'runtimeSHA256':rr['sha256'],'portableSHA256':sr['sha256']}
    if baseline:
       old,ob=read_glb(baseline)
       clips={c['name']:signature(old,ob,c) for c in old['animations']}
       current={c['name']:signature(g,b,c) for c in g['animations']}
       assert current==clips,'Original motion or equipment curves changed'
       result['originalClipAndEquipmentChannelSHA256']=current
    return result

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('runtime',type=Path);p.add_argument('standalone',type=Path)
    p.add_argument('--baseline',type=Path,help='Original golfer including all eight clips')
    p.add_argument('--output',type=Path)
    args=p.parse_args()
    report=verify(args.runtime,args.standalone,args.baseline)
    if args.output:args.output.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='supportPerHelper'},indent=2))
