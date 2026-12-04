"""Author Glasshouse Estate's original ornamental borders and terrace climbers in Y-up metres."""
import math
import random

import numpy as np


def v(x,y,z):
    return np.array((x,y,z),dtype=float)


UP=v(0,1,0)
PI=math.pi
TAU=math.tau
sin,cos=math.sin,math.cos


def unit(p):
    return p / max(np.linalg.norm(p),1e-9)


def axis(a):
    return v(cos(a),0,sin(a))


def palette(register):
    # Albedo, rather than white highlights painted into the materials, supplies the colour.
    for name,colour in [
        ('Leaf, deep malachite','40583A'),('Leaf, olive blade','71963F'),
        ('Leaf, new chartreuse','B6C864'),('Leaf, new midrib','C8D38A'),
        ('Leaf, oxblood stem','876755'),('Leaf, herb stem','687644'),
        ('Leaf, bract shadow','60684A'),('Bud, old mauve','9F7976'),
        ('Bud, blush tip','CCAA8F'),('Bud, copper curl','BD915A'),
        ('Leaf, foxglove rosette','5E773E'),('Flower, elderberry','9C6282'),
        ('Flower, rose dusk','C4809E'),('Flower, dusky mauve','A888AE'),
        ('Flower, silk lip','ECBCCD'),('Flower, dark throat','70485F'),
        ('Flower, ochre anther','D7A15A'),('Leaf, trained ivy','55683B'),
        ('Leaf, spring ivy','879650'),('Leaf, moss shade','53644A'),('Yew, fresh tips','708242')]:
        register(name,colour,rough=.61 if 'Leaf,' in name else .78)


def lance(g,material,base,forward,width_axis,length,width,droop,detail,tint=1.,rib=False):
    """A folded blade with a smooth ridge and slightly different growth on its two edges."""
    n=unit(np.cross(forward,width_axis))
    if n[1]<0:n=-n
    stations=[(0,.025)]
    for i in range(1,detail):
        u=i/detail
        contour=sin(PI*u**.8)**.76
        if rib:
            stations.extend([(u-.025,contour*.78),(u,contour)])
        else:
            stations.append((u,contour))
    stations.append((1,.008))
    def pt(t,f,side):
        centre=base+forward*(length*t)+UP*(length*(.18*sin(PI*t)-droop*t*t))
        vein=width*.23*sin(PI*t)*(1-abs(side))
        return centre+width_axis*(width*f*side*(1+.04*sin(t*4+side)))+n*vein
    for sign in (-1,1):
        for (u,wu),(t,wt) in zip(stations,stations[1:]):
            lift=.75 if sign<0 else .97
            def col(x,edge):
                intensity=tint*(.60+.32*x+.07*edge)*lift
                return (intensity, intensity*(.96+.02*x),intensity*(.79+.16*x))
            p,q,r,s=pt(u,wu,0),pt(u,wu,sign),pt(t,wt,sign),pt(t,wt,0)
            g.quad(material,p,q,r,s,cols=(col(u,0),col(u,1),col(t,1),col(t,0)))
    if rib:
        # Near leaves receive a continuous flush vein; its width tapers to a hairline.
        last=None
        for t in (.06,.25,.5,.74,.94):
            p=pt(t,0,0)+n*.001
            half=width_axis*width*.043*(1-t)**.55
            row=(p-half,p+half)
            if last is not None:g.quad('Leaf, new midrib',last[0],last[1],row[1],row[0])
            last=row


def sepal(g,p,direction,rise,spread,m):
    side=unit(np.cross(UP,direction))*spread
    front=p+direction*(spread*.78)+UP*rise*.30
    tip=p+direction*spread*1.57+UP*rise
    a=p-side*.13;b=front-side;c=front+side
    ridge=front+direction*spread*.38
    g.tri(m,a,b,ridge);g.tri(m,a,ridge,c)
    g.tri(m,b,tip,ridge);g.tri(m,ridge,tip,c)


def fan_plant(g,low):
    rng=random.Random(2862)
    # Three separately silhouetted crowns; fan tips project beyond the flowering top.
    stems=[(0.,.02,1.48,.07,.12),(-.32,.19,.91,-.25,.1),(.28,-.18,1.08,.32,-.24)]
    for i,(x,z,height,leanx,leanz) in enumerate(stems[:2] if low else stems):
        root=v(x,0,z)
        def stalk(t):
            return root+v(leanx*t**1.4,height*t,leanz*t*t)
        g.sweep('Leaf, herb stem',[stalk(n/3) for n in range(4)],[.031,.021,.016,.010],5)
        tiers=(.36,.75) if low else (.23,.39,.59,.78,.88)
        for j,t in enumerate(tiers):
            origin=stalk(t)
            for k in (0,1):
                a=i*1.4+j*2.33+k*PI+rng.uniform(-.25,.25)
                out=axis(a)
                far=.26*(1.22-.52*t)
                end=origin+out*far+UP*(.07+.065*t)
                g.tube('Leaf, oxblood stem',origin,end,.010 if low else .013,.0035,4)
                fore=unit(out+UP*(.19+.48*t+rng.uniform(-.25,.27)))
                cross=axis(a+PI/2)
                tilt=rng.uniform(-.50,.5)
                cross=unit(cross*cos(tilt)+np.cross(fore,cross)*sin(tilt))
                plane=unit(np.cross(fore,cross))
                main=(.82-.18*t)*(1 if i==0 else .84)
                mat='Leaf, new chartreuse' if t>.76 else 'Leaf, olive blade' if t>.33 else 'Leaf, deep malachite'
                for f in ((-3,-1,0,1,3) if low else range(-3,4)):
                    ang=f*(.31+rng.uniform(-.017,.017))
                    blade=unit(fore*cos(ang)+cross*sin(ang))
                    side=unit(np.cross(plane,blade))
                    length=main*(1-abs(f)*.150)*rng.uniform(.92,1.06)
                    lance(g,mat,end,blade,side,length,length*(.113 if abs(f)<2 else .13),
                          .53-.29*t,3 if low else 7,.84+rng.random()*.15,not low)
        # Overlapping tapered bracts catch a pink-gold rim. The lower third of the crown is leafy.
        for j in range(6 if low else 15):
            frac=j/(6 if low else 15)
            az=j*2.399+i*.7
            d=axis(az)
            center=stalk(.88)+UP*(frac*.26)+d*(.043*(1-frac))
            span=.043*(1-.62*frac)
            g.orb('Bud, old mauve' if frac>.34 else 'Leaf, bract shadow',center,(span,span*1.27,span),3,5)
            for k in range(2 if low else 4):
                f=axis(az+k*2.32)
                sepal(g,center+f*span*.56,f,.08-.030*frac,span*.67,
                      'Bud, blush tip' if j%4==1 else 'Leaf, new chartreuse' if frac<.4 else 'Bud, old mauve')
    return g


def foxgloves(g,low):
    rng=random.Random(176)
    # Large, separated spires and clusters of shaded bells avoid a confetti texture at tee distance.
    stems=5 if low else 12
    for i in range(stems):
        a=i*2.399;rad=math.sqrt((i+.5)/stems)
        base=v(cos(a)*rad*1.02,0,sin(a)*rad*.72)
        tall=rng.uniform(.54,.96) if i<6 else rng.uniform(.31,.58)
        across=axis(a+.64)
        crown=base+UP*tall+across*.08
        g.sweep('Leaf, herb stem',[base,base+UP*tall*.52,crown-UP*.13,crown],[.013,.009,.006,.003],4)
        for k in range(3 if low else 5):
            ang=k*2.399 + a
            fw=unit(axis(ang)+UP*(.56 if k<3 else 1.0))
            lance(g,'Leaf, foxglove rosette',base+UP*.05,fw,axis(ang+PI/2),tall*.45,.060,.3,3)
        bells=4 if low else 9
        tint=['Flower, rose dusk','Flower, elderberry','Flower, dusky mauve','Flower, rose dusk'][i%4]
        for j in range(bells):
            t=(j+.5)/bells
            bearing=j*2.38+i*.66
            d=axis(bearing);sy=axis(bearing+PI/2)
            dow=unit(d*.47-UP*.90)
            face=unit(np.cross(dow,sy))
            origin=base+UP*tall*(.51+t*.45)+across*(.04+t*.045)
            attach=origin+d*.051+UP*.017
            g.tube('Leaf, herb stem',origin,attach,.005,.003,3)
            dz=.085*(1-.48*t)*(tall/.76)**.42
            if t>.79:
                g.orb(tint,attach+d*.013,(dz*.40,dz*.68,dz*.40),3,5); continue
            sides=5 if low else 8
            def circle(deep,radius,ang):
                lower_lip=(.5+.5*cos(ang))**3
                return attach+d*.012+dow*(deep*dz)+sy*dz*sin(ang)*radius+face*dz*cos(ang)*(radius+(lower_lip*.13 if deep>.8 else 0))
            for u in range(sides):
                aa=TAU*u/sides;bb=TAU*(u+1)/sides
                g.quad(tint,circle(0,.14,aa),circle(0,.14,bb),circle(.48,.53,bb),circle(.48,.53,aa))
                g.quad(tint,circle(.48,.53,aa),circle(.48,.53,bb),circle(1.,.55,bb),circle(1.,.55,aa))
                g.quad('Flower, silk lip',circle(1.,.55,aa),circle(1.,.55,bb),circle(.94,.45,bb),circle(.94,.45,aa))
                g.tri('Flower, dark throat',circle(.94,.45,aa),circle(.94,.45,bb),attach+dow*dz*.41)
    return g


def terrace_climbers(g):
    """Cushioned ivy, tumbling leaders and foliage facing both side walls of the stone terrace."""
    rng=random.Random(7726)
    for run,sites in [('front',[-18.4,-16.7,-13.1,-11.85,-8.5,-5.3,4.5,7.6,9.4,12.5,14.1,17.7,19]),
                      ('left',[-8.7,-7.6,-5.1,-1.0,1.7,4.8,7.6]),
                      ('right',[-9.1,-7.1,-4.3,-3.1,-.1,2.7,5.9,7.5])]:
        out=v(0,0,-1) if run=='front' else v(-1 if run=='left' else 1,0,0)
        along=v(1,0,0) if run=='front' else v(0,0,1)
        center=v(0,0,-10.45) if run=='front' else v((-1 if run=='left' else 1)*19.98,0,0)
        for j,site in enumerate(sites):
            spread=rng.uniform(.62,1.42)
            cover=rng.uniform(.67,1.75)
            start=center+along*site
            def wall(a,h,d):
                return start+along*a+UP*h+out*d
            # A branch-trained mat lies across the face of the wall. Its silhouette is
            # built from overlapping lobed sprays; separate sprays catch different light.
            for n in range(24):
                phase=(n+.5)/24
                ax=(2*phase-1)*spread
                crown=max(.09,1-((2*phase-1)*.93)**2)
                yy=.03-.31*abs(2*phase-1)-rng.random()*(.15+.36*crown)
                along1=wall(ax,yy,.09+rng.random()*.06)
                reach=rng.uniform(.18,.38)
                branchdir=unit(along*(rng.random()-.5)*1.6+UP*(rng.random()*.7-.6)+out*.55)
                tip=along1+branchdir*reach
                g.tube('Leaf, herb stem',along1,tip,.015,.005,4)
                for k in range(7):
                    value=k/7
                    sign=1 if k%2==0 else -1
                    base=along1+branchdir*value*reach
                    d=unit(branchdir*.38+along*sign*(.5+rng.random()*.4)+out*.25+UP*(.25-rng.random()*.77))
                    across=unit(np.cross(out,d)+UP*rng.uniform(-.17,.17))
                    le=rng.uniform(.11,.23);wi=le*rng.uniform(.38,.62)
                    ridge=base+d*le*.52+out*le*.16
                    m='Leaf, spring ivy' if (n+k+j)%6<2 else 'Leaf, trained ivy'
                    tip=base+d*le*1.10
                    for sign2 in (-1,1):
                        lobe=base+d*le*.28+across*wi*sign2
                        shoulder=base+d*le*.71+across*(wi*.61)*sign2
                        g.tri(m,base,lobe,ridge)
                        g.tri(m,ridge,lobe,shoulder)
                        g.tri(m,ridge,shoulder,tip)
            for n in range(3):
                dx=(n-1)*spread*.46+rng.uniform(-.16,.16)
                end=cover*(.85+.18*cos(n+j))
                points=[wall(dx+sin(t*6+n)*(.13+t*.14),.03-end*t,.10-.035*t) for t in (0,.28,.61,1)]
                g.sweep('Leaf, herb stem',points,[.024,.019,.014,.004],4)
                for k in range(7+n):
                    t=k/(7+n)
                    pos=wall(dx+sin(t*6+n)*(.13+t*.14),.07-end*t,.14)
                    for sign in (-1,1):
                        scale=(1-t*.66)*rng.uniform(.13,.21)
                        dire=unit(along*(sign*rng.uniform(.46,.83))-UP*rng.uniform(.15,.7)+out*.14)
                        side=unit(np.cross(out,dire))
                        base=pos+along*sign*.04
                        mid=base+dire*scale*.48+out*.043
                        tip=base+dire*scale*1.28
                        m='Leaf, spring ivy' if (j+n+k)%6==0 else 'Leaf, trained ivy'
                        for k2 in (-1,1):
                            lobe=mid+side*k2*scale*.51
                            g.tri(m,base,lobe,mid+out*.018)
                            g.tri(m,mid+out*.018,lobe,tip)
            # Plant low, irregular yew cushions below the trained ivy; their roots
            # descend into the hillside, leaving steps and putts fully clear.
            if (j%4)!=1:
                ax=spread*.16
                foundation=wall(ax,-2.23,.80)
                for n in range(3):
                    pos=foundation+along*((n-1)*.48)+out*(.11*sin(n+j))
                    radius=rng.uniform(.44,.72)
                    high=rng.uniform(.49,.86)
                    phases=[rng.random()*TAU for _ in range(3)]
                    def green(t,a):
                        # A broad shoulder falls into individual sprays at the periphery.
                        up=sin(t)
                        breadth=cos(t)*radius*(.95+.13*cos(3*a+phases[0])+.059*sin(6*a+phases[1]))
                        shoulder=high*(up+.06*sin(3*a+phases[2])*cos(t))
                        normal=unit(along*cos(a)*cos(t)+out*sin(a)*cos(t)+UP*(up*.90))
                        return pos+along*cos(a)*breadth+out*sin(a)*breadth*.79+UP*shoulder,normal
                    rings=5;sides=12
                    for q in range(rings):
                        for k in range(sides):
                            data=[green(-PI/2+PI*t/rings,TAU*a/sides) for t,a in
                                  ((q,k),(q+1,k),(q+1,k+1),(q,k+1))]
                            points,normals=zip(*data)
                            g.quad('Yew, fresh tips',*points,norms=normals,
                                   cols=tuple((.63+.34*max(0,z[1]),.69+.29*max(0,z[1]),.71+.22*max(0,z[1])) for z in normals))
                    for k in range(33):
                        t=rng.uniform(-.2,1.25);a=k*2.399
                        tip,nn=green(t,a)
                        # Crown sprigs carry actual paired tapering leaves along the skyline.
                        lift=(.076+rng.random()*.067)
                        lat=unit(np.cross(nn,UP+out*.19))
                        m='Leaf, spring ivy' if k%8==0 else 'Yew, fresh tips'
                        for sign in (-1,1):
                            base=tip+nn*.018
                            end=base+nn*lift+lat*sign*lift*.43
                            g.quad(m,base,base+nn*lift*.44+lat*lift*.28*sign,end,
                                   base+nn*lift*.58-lat*lift*.11*sign)
    return g


def register_garden(materials): palette(materials)


if __name__=='__main__':
    from build_estate import Geometry, mat, terrace
    register_garden(mat)
    for low in (False,True):
        suffix='-lod' if low else ''
        fan_plant(Geometry(),low).save('seven-leaf-border'+suffix)
        foxgloves(Geometry(),low).save('foxglove-bed'+suffix)
    terrace()
