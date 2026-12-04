"""Add the estate skin's portrait and limb controls to the 66-joint golf rig.

The brow, eyeball, lip and lash pivots are measured from the actual component
vertices. The blink is fitted to the two existing eyelid seams in bind metres.
The original joints, inverse binds, and all weights on fingers and club stay intact.
"""
import numpy as np
from geometry import smooth, unit

SAMPLES = np.linspace(0, 1, 7)
HEAD = 'head_aimcont_06'

def surface_edge(chunk, lower):
    pos,_,uv,*_ = chunk
    # Blender's glTF exporter flips V. The upper free edge has V=1.
    v = 0 if lower else 1
    primary = np.isclose(uv[:,1],v,atol=.0002)
    us = np.unique(np.round(uv[primary,0],5))
    edge = np.array([pos[primary & np.isclose(uv[:,0],u,atol=.00002)].mean(0) for u in us])
    return np.stack([np.interp(SAMPLES,us,edge[:,a]) for a in range(3)],axis=1)

def curve_parameter(pos, curve):
    segments=np.diff(curve,axis=0)
    rel=pos[:,None,:]-curve[None,:-1,:]
    t=np.clip((rel*segments).sum(2)/np.maximum((segments**2).sum(1),1e-12),0,1)
    dist=((rel-t[:,:,None]*segments)**2).sum(2)
    ix=dist.argmin(1)
    return (ix+t[np.arange(len(pos)),ix])/(len(curve)-1)

def apply_detail_rig(s):
    chunks={c[-1]:c for entries in s.groups.values() for c in entries}
    positions=list(s.bonepos.copy())
    def joint(name,parent,p,role,side=None,**data):
        par=s.bones[parent]
        ix=len(positions);p=np.asarray(p,dtype=float)
        assert ix<256 and ix==len(s.g['nodes'])
        s.bones[name]=ix;positions.append(p)
        desc={'role':role,**data}
        if side is not None:desc['side']=side
        s.g['nodes'].append({'name':name,'translation':(p-positions[par]).tolist(),'extras':{'boofioDetail':desc}})
        s.g['nodes'][par].setdefault('children',[]).append(ix)
        return ix

    def named(prefix,side):
        return next(c for n,c in chunks.items() if n.startswith(prefix) and n.endswith(str(side)) and ((side<0)==n.endswith('-1')))

    def row_replace(j,w,source,destination,fraction):
        fraction=np.broadcast_to(np.clip(fraction,0.,1.),(len(j),))
        by_source=w*(j==source)
        amount=by_source.sum(1)*fraction
        if amount.max()<1e-7:return j,w
        k=np.column_stack([j,np.full(len(j),destination,dtype=j.dtype)])
        m=np.column_stack([w-by_source*fraction[:,None],amount])
        choice=np.argsort(-m,axis=1,kind='stable')[:,:4]
        k=np.take_along_axis(k,choice,axis=1)
        m=np.take_along_axis(m,choice,axis=1)
        return k,m/m.sum(axis=1)[:,None]

    def band_weights(j,w,bones,u,amount):
        distance=np.clip(u,0,1)*(len(bones)-1)
        a=np.minimum(len(bones)-2,distance.astype(int));t=distance-a
        amount=np.broadcast_to(np.clip(amount,0,1),(len(j),))
        js=j.copy();ws=w.copy()
        js[:,0]=np.array(bones)[a];ws[:,0]=amount*(1-t)
        js[:,1]=np.array(bones)[a+1];ws[:,1]=amount*t
        js[:,2]=s.bones[HEAD];ws[:,2]=1-amount
        ws[:,3]=0
        return js,ws

    side_data={}
    for side,sgn in [('L',1),('R',-1)]:
        eye=named('Eye • painted petrol iris',sgn)[0]
        center=(eye.min(0)+eye.max(0))/2
        gaze=joint(f'{side}_eye_gaze',HEAD,center,'eye',side)
        upper=surface_edge(named('Eye • weighted upper hood',sgn),False)
        lower=surface_edge(named('Eye • lower lid',sgn),True)
        gap=lower-upper
        # The eyelids meet on the convex eyeball. The arc rises forward of the
        # chord; a little overlap at the seam prevents white pinholes at closure.
        d=np.linalg.norm(gap,axis=1);mid=upper+.71*gap
        outward=np.stack([unit(p-center) for p in mid])
        join=mid+outward*(.105*d*d/.047)[:,None]
        blink={}
        for name,edge,offset in [('upper',upper,.026),('lower',lower,-.026)]:
            bones=[]
            for i,p in enumerate(edge):
                delta=join[i]-p+offset*gap[i]
                bones.append(joint(f'{side}_lid_{name}_{i+1:02d}',HEAD,p,'lid',side,
                       travel=delta.tolist(),outward=outward[i].tolist()))
            blink[name]=(edge,bones)
        brow=named('Brow • brushed arch',sgn)[0]
        # Build the brow axis from its inner and outer ends in the turned head.
        lateral=unit(upper[-1]-upper[0]); canonical=(brow-brow.mean(0))@lateral*sgn
        inner=brow[canonical<np.quantile(canonical,.18)].mean(0)
        outer=brow[canonical>np.quantile(canonical,.82)].mean(0)
        brow_nodes=[joint(f'{side}_brow_{part}',HEAD,p,'brow',side,outer=i) for i,(part,p) in enumerate([('inner',inner),('tail',outer)])]
        smile=named('Smile • dimple',sgn)[0].mean(0)
        smile_node=joint(f'{side}_smile_corner',HEAD,smile,'smile',side)
        cheek_pos=center*.53+smile*.47
        cheek=joint(f'{side}_malar_cheek',HEAD,cheek_pos,'cheek',side)
        upper_id=21 if side=='L' else 38;fore_id=upper_id+1;wrist_id=upper_id+2
        upper_name=s.rig[upper_id]['name'];fore_name=s.rig[fore_id]['name']
        shoulder,elbow,wrist=[positions[i] for i in [upper_id,fore_id,wrist_id]]
        upper_ctrl=joint(f'{side}_upper_contour',upper_name,shoulder,'upperContour',side)
        fore_ctrl=joint(f'{side}_fore_contour',fore_name,elbow,'foreContour',side)
        shoulder_node=joint(f'{side}_deltoid_volume',f'{side}_upper_contour',shoulder,'sleeve',side)
        twists=[joint(f'{side}_forearm_twist_{i+1}',f'{side}_fore_contour',elbow+(wrist-elbow)*p,'twist',side,part=i) for i,p in enumerate([.42,.78])]
        side_data[sgn]=(gaze,blink,brow_nodes,np.stack([inner,outer]),smile,smile_node,cheek_pos,cheek,upper_id,fore_id,upper_ctrl,fore_ctrl,shoulder_node,twists)
    lip=next(c[0] for n,c in chunks.items() if n.startswith('Smile • velvet lower lip'))
    jaw_pos=lip.mean(0)+np.array([0,.026,-.065])
    jaw=joint('mandible_soft_tissue',HEAD,jaw_pos,'jaw')

    for mat,parts in s.groups.items():
        role=s.g['materials'][mat]['extras']['wardrobeRole']
        for i,(pos,n,uv,j,w,faces,name) in enumerate(parts):
            if role not in ('glove','cap','cap_trim','cap_hardware'):
                for sgn,(gaze,blink,brows,brow_axis,smile,corner,cheek_pos,cheek,upper,fore,uc,fc,sc,twists) in side_data.items():
                    if role in ('skin','shirt','shirt_trim','thread'):
                        shoulder,elbow,wrist=[positions[k] for k in [upper,fore,fore+1]]
                        j,w=row_replace(j,w,upper,uc,1.)
                        j,w=row_replace(j,w,fore,fc,1.)
                        if 'sleeve' in name.lower() or 'cuff' in name.lower() or 'arm' in name.lower():
                            t=(pos-shoulder)@(elbow-shoulder)/np.dot(elbow-shoulder,elbow-shoulder)
                            j,w=row_replace(j,w,uc,sc,.58*(1-smooth(.16,.89,t)))
                            t=(pos-elbow)@(wrist-elbow)/np.dot(wrist-elbow,wrist-elbow)
                            j,w=row_replace(j,w,fc,twists[1],.86*smooth(.38,.92,t))
                            j,w=row_replace(j,w,fc,twists[0],.91*smooth(.02,.41,t)*(1-smooth(.62,1,t)))
                    if name.startswith('01 • Sculpted'):
                        amount=.66*np.exp(-(((pos-cheek_pos)/[.066,.055,.06])**2).sum(1)*1.12)
                        j,w=row_replace(j,w,s.bones[HEAD],cheek,amount)
                    if name.startswith('Smile •') and 'dimple' not in name:
                        influence=smooth(.085,.018,np.linalg.norm(pos-smile,axis=1))
                        j,w=row_replace(j,w,s.bones[HEAD],corner,.79*influence)
                    if not name.endswith(str(sgn)) or ((sgn<0)!=name.endswith('-1')):continue
                    if name.startswith('Eye • painted petrol iris'):
                        j,w=row_replace(j,w,s.bones[HEAD],gaze,1)
                    if name.startswith('Eye •'):
                        upper_lid=any(t in name for t in ['upper hood','upper lash','lid fold'])
                        lower_lid=any(t in name for t in ['lower lid','waterline'])
                        if upper_lid or lower_lid:
                            edge,bones=blink['upper' if upper_lid else 'lower']
                            if 'hood' in name or 'lower lid' in name:
                                u=uv[:,0];amount=smooth(0,.85,uv[:,1] if upper_lid else 1-uv[:,1])
                            else:
                                u=curve_parameter(pos,edge);amount=.71 if 'fold' in name else 1.
                            j,w=band_weights(j,w,bones,u,amount)
                    if name.startswith('Brow •'):j,w=band_weights(j,w,brows,curve_parameter(pos,brow_axis),1.)
                    if name.startswith(('Moustache •','Smile • dimple')):
                        amount=1. if 'dimple' in name else .80*smooth(.083,.019,np.linalg.norm(pos-smile,axis=1))
                        j,w=row_replace(j,w,s.bones[HEAD],corner,amount)
                if name.startswith(('Smile • velvet','Smile • crooked','01 • Sculpted')):
                    amount=.68*np.exp(-(((pos-lip.mean(0))/[.071,.057,.07])**2).sum(1)) if name.startswith('01') else .75
                    j,w=row_replace(j,w,s.bones[HEAD],jaw,amount)
            parts[i]=(pos,n,uv,j,w,faces,name)
    inv=np.tile(np.eye(4),(len(positions),1,1));inv[:,:3,3]=-np.array(positions)
    skin=s.g['skins'][0];skin['joints']=list(range(len(positions)))
    skin['inverseBindMatrices']=s.acc(inv.transpose(0,2,1).reshape(-1,16),'MAT4')
    skin['name']=f'Boofio | {len(positions)} joints | golf and portrait'
    landmarks={}
    for material,entries in s.groups.items():
        offset=0
        for pos,n,uv,j,w,faces,name in entries:
            for side,sgn in [('L',1),('R',-1)]:
                if ((sgn<0)!=name.endswith('-1')) or not name.endswith(str(sgn)):continue
                if not name.startswith(('Eye • weighted upper hood','Eye • lower lid')):continue
                lower='lower lid' in name
                boundary=np.flatnonzero(np.isclose(uv[:,1],0. if lower else 1.,atol=.0002))
                samples=np.linspace(.13,.87,31)
                ix=[int(offset+boundary[np.argmin(np.abs(uv[boundary,0]-u))]) for u in samples]
                landmarks.setdefault(side,{})['lower' if lower else 'upper']={'material':material,'vertices':ix}
            offset+=len(pos)
    skin['extras']={'baseJointCount':len(s.rig),'detailRig':'estate-portrait-v1','eyelidLandmarks':landmarks}
