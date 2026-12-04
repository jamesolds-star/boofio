import math
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from geometry import grid,rings,ellipsoid,tube,lerp,smooth,blend
from cloth import swatches
T=math.tau

def make_body(s):
    jersey,check,rib,leather,folded=swatches(s)
    pique=s.addmat('Ivory pique','shirt',tex=jersey[0],norm=jersey[1],rough=.93)
    needle=s.addmat('Oat topstitch','thread',(180,158,127),.91)
    ivory=s.addmat('Pearl knit collar','shirt',tex=folded[0],norm=folded[1],rough=.85)
    green=s.addmat('Forest contrast rib','shirt_trim',(43,62,44),.84)
    cloth=s.addmat('Prince checker cloth','trousers',tex=check[0],norm=check[1],rough=.90)
    sock=s.addmat('Oat cable stockings','socks',tex=rib[0],norm=rib[1],rough=.94)
    welt=s.addmat('Stacked leather welt','shoes',(82,53,38),.49)
    shoe=s.addmat('Chestnut oxford uppers','shoes',tex=leather[0],norm=leather[1],rough=.41)
    throat=s.addmat('Oiled shoe throat','shoes',(76,47,32),.45)
    heel=s.addmat('Espresso outsole','shoe_sole',(49,37,28),.64)
    belt=s.addmat('Bridle waistband','waistband',(72,55,35),.57)
    gold=s.addmat('Brushed brass','hardware',(171,135,72),.40,.57)
    horn=s.addmat('Tortoise buttons','hardware',(68,45,26),.35)
    skin=s.addmat('Warm peach skin','skin',(231,160,116),.60)
    torso_profile=[(.585,.151,.123,.005),(.595,.189,.148,.009),(.612,.205,.156,.006),(.642,.207,.162,.008),
        (.692,.202,.155,.009),(.755,.191,.147,.006),(.800,.187,.137,-.001),(.827,.177,.134,-.006),
        (.850,.145,.123,-.007),(.871,.110,.105,-.005),(.887,.078,.078,-.003),(.892,.062,.060,.001)]
    def tw(p,a=None,v=None): return blend(3,4,smooth(.575,.749,p[1]))
    def tuck(p,a,v):
        y=p[1]
        # Fabric compresses above the waistband and at the back of the arms.
        # Low-frequency folds still cast light at the course-camera distance.
        gather=np.exp(-((y-.635)/.047)**2)
        waist=gather*(.0063*np.cos(9*a+.9*np.sin(v*5))+.0025*np.sin(5*a-v*5))
        side=np.sin(a)**4
        # A relaxed shirt laid over the lower ribs. Fold crests lift out of the
        # cloth, then return into the underarm instead of ringing the body.
        sidefold=.0055*side*np.cos((y-.641)*75+np.sin(a)*2.4)*np.exp(-((y-.708)/.071)**2)
        backfold=.0059*max(0,-np.cos(a))**2*np.cos((y-.662)*85+2*np.sin(a))*np.exp(-((y-.680)/.062)**2)
        breast=.0031*np.cos(5*a+.32*np.sin(v*4))*smooth(.68,.8,y)*(1-smooth(.82,.89,y))
        r=waist+sidefold+backfold+breast
        return p+[np.sin(a)*r,.0044*np.sin(a*4+.45)*np.sin(v*np.pi),np.cos(a)*r]
    rings(s,'Breathing knit polo body',pique,torso_profile,tw,tuck,uvscale=(3.08,1.40),nu=84,nv=54)
    rings(s,'Neck',skin,[(.849,.065,.059,0),(.871,.074,.067,.007),(.912,.075,.072,.010),(.947,.070,.074,.012),(.977,.063,.066,.016)],5,nu=45,nv=20)
    # The spread collar sits on the same shoulder surface as the shirt. The outer
    # edge forms two low triangular points, with an open V above the top button.
    torso_data=np.asarray(torso_profile)
    front_curve=PchipInterpolator(torso_data[:,0],torso_data[:,1:],axis=0)
    def shell(a,y):
        rx,rz,cz=front_curve(y)
        v=(y-torso_data[0,0])/(torso_data[-1,0]-torso_data[0,0])
        return tuck(np.array([rx*np.sin(a),y,cz+rz*np.cos(a)]),a,v)
    def collar(u,v):
        a=.255+u*(T-.51)
        front=max(0,np.cos(a))
        tip=np.exp(-((min(a,T-a)-.38)/.42)**2)
        y0=.889-.012*front
        y1=.855-.044*tip-.009*front
        inner=np.array([.084*np.sin(a),y0,-.005+.086*np.cos(a)])
        outer=shell(a,y1)+[.004*np.sin(a),.0018,.004*np.cos(a)]
        roll=.0055*np.sin(np.pi*v)
        p=lerp(inner,outer,v)+[roll*np.sin(a),roll*.28,roll*np.cos(a)]
        return p,4,(u*2,v)
    grid(s,'Turned spread collar',ivory,96,13,collar,mirror=True)
    # Rolled collar lip creates a real edge at grazing angles.
    collarline=[collar(u,1)[0] for u in np.linspace(0,1,93)]
    tube(s,'Folded collar binding',ivory,collarline,.0026,4,9)
    # The upright collar stand bridges the neckline and folded collar at the nape.
    def collarstand(u,v):
        a=.14+u*(T-.28);front=max(0,np.cos(a));y=.876+.026*v-.013*front
        p=[(.091-.010*v)*np.sin(a),y,-.004+(.088-.006*v)*np.cos(a)]
        return p,4,(u*2,v)
    grid(s,'Knitted collar stand',ivory,80,8,collarstand)
    for pct,r,material,tag in [(.76,.0027,green,'Pine collar tipping')]:
        path=[collar(u,pct)[0] for u in np.linspace(0,1,92)]
        tube(s,tag,material,path,r,4,9)
    # Sample the same folded, skinned torso as the shirt beneath the button strip.
    # A straight plane floats in front of the chest when the upper spine twists.
    def chest_front(x,y):
        rx,rz,cz=front_curve(y)
        a=np.arcsin(x/rx)
        v=(y-torso_data[0,0])/(torso_data[-1,0]-torso_data[0,0])
        return tuck(np.array([x,y,cz+rz*np.cos(a)]),a,v)
    def placket(u,v):
        y=.728+.132*v
        width=.031+.003*np.sin(np.pi*v)
        p=chest_front((u-.5)*width,y)
        p[2]+=.0016+.0013*(1-(2*u-1)**4)
        return p,tw(p),(u,v)
    grid(s,'Stitched polo placket',ivory,12,32,placket)
    for line in (.09,.91):
        points=[placket(line,v)[0]+[0.,0.,.00045] for v in np.linspace(.025,.96,26)]
        tube(s,'Placket thread',needle,points,.0006,tw,6)
    for i,y in enumerate((.824,.787,.750)):
        p=placket(.5,(y-.728)/.132)[0]+[0.,0.,.0024]
        ellipsoid(s,'Polished horn button '+str(i),horn,p,[.0085,.0085,.0030],tw,20,9)
        tube(s,'Cross-stitched button',needle,[p+[-.0021,-.0014,.0025],p+[.0021,.0014,.0025]],.00065,tw,6)
    # Flat-felled side and yoke seams divide the shoulder panels. The seams
    # follow the same wrinkles and skin weights as the patterned knit beneath.
    def seam(name,material,curve,start,end,radius):
        path=[curve(t) for t in np.linspace(start,end,46)]
        tube(s,name,material,path,radius,tw,7)
    for sign in (-1,1):
        def side_seam(y):
            a=sign*(1.66+.09*np.sin((y-.60)*12))
            return shell(a,y)+[np.sin(a)*.0013,0,np.cos(a)*.0013]
        seam('English side seam',ivory,side_seam,.605,.792,.0014)
    def yoke(a):
        y=.826-.020*np.cos(a-np.pi)
        return shell(a,y)+[np.sin(a)*.0018,0,np.cos(a)*.0018]
    seam('Set-in back yoke',ivory,yoke,1.40,4.88,.0016)
    # Tailored jersey sleeves in T bind. Wrist radius is matched to the glove cuff.
    for side in (1,-1):
        arm,fore,hand=(21,22,23) if side==1 else (38,39,40)
        def weights(x):
            if x<.204:return blend(4,arm,smooth(.12,.204,x))
            return blend(arm,fore,smooth(.274,.342,x))
        def limb(name,mat,sections,texture=(1,1),folds=False,nu=50):
            data=np.array(sections);curve=PchipInterpolator(data[:,0],data[:,1:],axis=0)
            def vtx(u,v):
                a=u*T;x=data[0,0]+v*(data[-1,0]-data[0,0]);ry,rz,y,z=curve(x)
                little=(.0051*np.sin(5*a+v*1.3)+.0028*np.cos(3*a-v*4))*np.sin(np.pi*v) if folds else 0
                if mat==skin:
                    # Olecranon and the tops of the two forearm muscles blend into
                    # the wrist, maintaining a continuous, slightly asymmetric arm.
                    little+=.0049*np.exp(-((x-.310)/.030)**2)*(.35+.65*max(0,-np.sin(a)))
                    little+=.0036*np.exp(-((x-.365)/.053)**2)*np.cos(2*a-.48)
                if folds:
                    little+=.0054*np.exp(-((v-.63)/.23)**2)*max(0,-np.cos(a))**2*np.sin(10*v+2.8*np.sin(a))
                p=[side*x,y+(ry+little)*np.cos(a),z+(rz+little)*np.sin(a)]
                return p,weights(x),(u*texture[0],v*texture[1])
            grid(s,name,mat,nu,25,vtx,mirror=side<0)
        limb('Peach forearm, bent elbow',skin,[(.211,.053,.054,.809,-.004),(.249,.062,.060,.805,-.002),
            (.273,.067,.067,.804,.000),(.298,.066,.064,.805,-.002),(.316,.061,.064,.805,-.006),(.348,.065,.065,.807,-.007),
            (.377,.058,.059,.810,-.008),(.416,.047,.049,.809,-.005),(.446,.043,.044,.808,-.005),(.462,.042,.041,.808,-.005)])
        limb('Set-in short sleeve with underarm folds',pique,[(.113,.065,.069,.817,-.002),(.139,.078,.079,.819,-.001),
            (.164,.085,.084,.816,-.001),(.192,.088,.085,.812,-.002),(.221,.082,.079,.808,-.004),
            (.241,.078,.075,.805,-.006),(.252,.072,.071,.805,-.006),(.262,.071,.069,.804,-.005)],(1.47,.84),True,60)
        limb('Rolled ribbed sleeve edge',ivory,[(.243,.073,.073,.805,-.006),(.246,.079,.078,.805,-.006),
            (.250,.077,.076,.805,-.006),(.262,.075,.074,.805,-.005),(.269,.071,.072,.805,-.005),(.272,.068,.069,.805,-.005)])
        limb('Pine cuff tipping',green,[(.252,.0773,.0768,.805,-.006),(.257,.0766,.0760,.805,-.0056)])
    def seat(p,a=None,v=None):
        thigh=54 if p[0]>=0 else 60
        return blend(thigh,3,smooth(.472,.577,p[1]))
    # Shared upper boundary with bifurcated breeches; relaxed fullness at the thigh, gathered below knee.
    rings(s,'Breeches seat',cloth,[(.516,.216,.154,-.006),(.536,.217,.153,-.005),(.555,.215,.15,-.002),
        (.579,.208,.147,.001),(.604,.195,.141,.005),(.624,.188,.133,.005)],seat,nu=80,nv=23,uvscale=(10.65,1.42))
    rings(s,'Narrow bridle waist',belt,[(.589,.197,.145,.006),(.594,.201,.149,.006),(.616,.197,.145,.005),(.622,.191,.142,.004)],3,nu=82,nv=12)
    for sign in (1,-1):
        thigh,calf,foot=(54,55,56) if sign==1 else (60,61,62)
        center=.111396
        rows=[(.279,.063,.064,.004),(.291,.071,.069,.005),(.304,.088,.084,.003),(.321,.107,.104,.002),
              (.350,.115,.115,-.001),(.379,.118,.123,-.003),(.417,.121,.128,-.004),(.457,.119,.137,-.005),
              (.481,.114,.146,-.005),(.516,.11,.154,-.006)]
        data=np.array(rows);curve=PchipInterpolator(data[:,0],data[:,1:],axis=0)
        def pant(u,v):
            y=.279+v*.237;a=u*T;ar=.111396;radius,depth,z=curve(y)
            q=smooth(.397,.516,y);inner=min(0,np.sin(a))
            gather=np.exp(-((y-.317)/.044)**2)
            pleat=.0092*(np.cos(a*7-.63)+.49*np.cos(a*4+.28))*gather
            pleat+=.0042*np.sin(5*a+(y-.37)*16)*np.exp(-((y-.373)/.071)**2)
            orig=center+(radius+pleat)*np.sin(a)
            end=.216*max(0,np.sin(a));x=sign*(orig*(1-q)+end*q)
            z=z+(depth+pleat)*np.cos(a)
            p=[x,y-.042*q*inner**2,z]
            if y>.457:w=blend(thigh,3,smooth(.473,.579,y))
            else:w=blend(calf,thigh,smooth(.264,.357,y))
            # Two motif repeats span the face of an individual leg. Maintain scale through the seat.
            return p,w,(u*7.0+(0 if sign==1 else .5),-(y-.279)*13.8)
        grid(s,'Gathered plus fours',cloth,80,52,pant,mirror=sign<0)
        def sockShape(p,a,v):
            r=.00135*np.cos(a*34);return p+[sign*center+np.sin(a)*r,0,np.cos(a)*r]
        def lower(p,a,v):return blend(foot,calf,smooth(.131,.190,p[1]))
        rings(s,'Long ribbed stockings',sock,[(.095,.055,.051,.001),(.128,.059,.059,.001),
            (.158,.055,.055,.003),(.192,.052,.054,.006),(.222,.055,.056,.006),
            (.273,.061,.061,.004),(.292,.065,.064,.005)],lower,sockShape,nu=100,nv=23,uvscale=(1.4,1))
        def band(p,a,v):return p+[sign*center,0,0]
        rings(s,'Forest knicker garter',green,[(.274,.063,.065,.005),(.277,.065,.068,.005),
            (.289,.067,.070,.005),(.292,.065,.067,.005)],calf,band,nu=55,nv=8)
        make_shoe(s,sign,foot,shoe,heel,welt,throat,needle,gold)
    # Subtle brass buckle, belt loops and stitching at the back yoke.
    box=[[-.025,.596,.154],[.025,.596,.154],[.025,.617,.152],[-.025,.617,.152],[-.025,.596,.154]]
    tube(s,'Squarish brass buckle',gold,box,.0035,3,12)
    tube(s,'Buckle tongue',gold,[[0,.608,.155],[.026,.609,.157]],.0016,3,8)
    for a in [-2.45,-1.15,-.55,.55,1.15,2.45]:
        path=[[.201*np.sin(a),y,.006+.15*np.cos(a)] for y in [.587,.595,.608,.62]]
        tube(s,'Ivory keeper loop',needle,path,.0043,3,10)
    for side in [-1,1]:
        path=[]
        for i in range(26):
            u=i/25;a=side*(.60+u*.59);y=.587-u*.079
            path.append([.216*np.sin(a),y,-.002+.153*np.cos(a)])
        tube(s,'Inset slanted pocket welt',belt,path,.0023,lambda p:seat(p),7)
    return {'shirt':pique,'green':green}

def make_shoe(s,side,foot,upper,sole,welt,trim,thread,metal):
    cx=side*.111396
    # Sculpted last: rear counter, high instep and broad round toe. Horizontal rings are asymmetric fore and aft.
    def layer(name,mat,profile):
        dt=np.array(profile);intp=PchipInterpolator(dt[:,0],dt[:,1:],axis=0)
        def vtx(u,v):
            a=u*T;y=dt[0,0]+v*(dt[-1,0]-dt[0,0]);rx,rz,cz=intp(y)
            cs=np.cos(a); p=[cx+rx*np.sin(a)*(1+.11*cs),y,cz+rz*cs]
            return p,foot,(u*2,-v)
        grid(s,name,mat,68,23,vtx)
        for ix,rev in [(0,True),(-1,False)]:
            y,rx,rz,cz=dt[ix];pos=[[cx,y,cz]];tri=[]
            for a in np.linspace(0,T,65):
                pos.append([cx+rx*np.sin(a)*(1+.11*np.cos(a)),y,cz+rz*np.cos(a)])
            for i in range(1,65):tri.append((0,i,i+1) if rev else (0,i+1,i))
            s.mesh(name+' bed',mat,pos,tri,None,foot)
    layer('Flexible dark outsole',sole,[(.004,.085,.129,.040),(.009,.093,.136,.04),(.025,.096,.142,.041),(.032,.094,.141,.041)])
    layer('Burnished welt',welt,[(.027,.096,.143,.041),(.031,.098,.143,.041),(.036,.097,.143,.041),(.039,.093,.139,.040)])
    # The toe box has a fuller top line and a lower vamp ahead of the instep.
    last=[(.035,.092,.140,.041),(.044,.095,.145,.042),(.064,.095,.146,.042),(.080,.093,.142,.040),
        (.093,.089,.126,.032),(.108,.083,.106,.022),(.123,.073,.089,.011),(.136,.067,.074,-.001),
        (.146,.060,.063,-.005),(.148,.048,.052,-.006)]
    layer('Rounded calfskin brogue',upper,last)
    profile=np.array(last)
    ys=np.linspace(.044,.151,170)
    rx,rz,cz=PchipInterpolator(profile[:,0],profile[:,1:],axis=0)(ys).T
    def top(x,z):
        cosine=(z-cz)/rz
        widths=rx*(1+.11*cosine)*np.sqrt(np.maximum(0,1-cosine**2))
        inside=(np.abs(cosine)<1)&(abs(x)<widths)
        return float(ys[inside][-1]) if inside.any() else float(ys[0])
    def saddle(u,v):
        x=(u*2-1)*.076
        z=.057+.027*np.cos(np.pi*(u-.5))+(v-.5)*.027
        return [cx+x,top(x,z)+.0019,z],foot,(u,v)
    grid(s,'Overlapping oxford quarters',trim,55,8,saddle,mirror=True)
    for v in [.085,.91]:
        path=[]
        for u in np.linspace(.015,.985,52):
            p,_,_=saddle(u,v);p[1]+=.0008;path.append(p)
        tube(s,'Burnished panel edge',welt,path,.0012,foot,7)
    topline=[]
    for a in np.linspace(0,T,91):
        x=.054*np.sin(a);z=-.008+.057*np.cos(a)
        topline.append([cx+x,top(x,z)+.0017,z])
    tube(s,'Rolled leather shoe collar',trim,topline,.0032,foot,9)
    # The toe-cap seam wraps down the sides, with its stitch line following the
    # same measured last. A light flex crease is recessed into the toe leather.
    capline=[]
    for u in np.linspace(-1,1,75):
        x=u*.084;z=.100+.019*(1-u*u)
        capline.append([cx+x,top(x,z)+.0011,z])
    tube(s,'Toe cap skived seam',welt,capline,.0016,foot,7)
    for i in range(1,72,4):
        path=[np.array(capline[k])+[0,.0009,-.0041] for k in (i,i+1,i+2)]
        tube(s,'Toe cap stitch',trim,path,.00072,foot,5)
    # Low Derby lacing. Eyelets and the crossed gathers sit on the actual tongue.
    for k in range(3):
        z=.046+k*.012; h=.022+.006*k
        for side in (-1,1):
            x=side*h
            center=[cx+x,top(x,z)+.0021,z]
            ellipsoid(s,'Blackened brass eyelet',metal,center,[.0039,.0018,.0039],foot,12,6)
            if k<2:
                path=[]
                for u in np.linspace(0,1,17):
                    xx=(1-u)*x-u*side*(h+.006)
                    zz=z+.012*u
                    path.append([cx+xx,top(xx,zz)+.0033+.0020*np.sin(np.pi*u),zz])
                tube(s,'Waxed flat derby lace',trim,path,.0018,foot,7)
    for sgn in [-1,1]:
        for i in range(13):
            a=(i+.1)/13*np.pi
            x=.087*np.sin(a)*sgn;z=.036+.139*np.cos(a)
            e=a+.094
            tube(s,'Welt stitch',thread,[[cx+x,.03566,z],[cx+.087*np.sin(e)*sgn,.03566,.036+.139*np.cos(e)]],.0008,foot,5)
