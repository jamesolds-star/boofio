// Render exact X/Z paths from the state integrator against the surveyed OSM rings.
import {geometry,tee,pin} from './prince7.mjs'
import {routes,runRoute} from './prince7-routes.mjs'

const traces=routes.map(runRoute), ink='#22372D', paper='#F9F8EF', light='#F1F2E5'
const colors=['#A6421D','#206286','#705382']
const surfaces={tee:'#AABE8D',fairway:'#C0CEA8',green:'#90B186',bunker:'#E4C891'}
const f=n=>n.toFixed(2)
function plot({x,y,width,height,centerX,centerZ,scale,id,active}){
  const xy=(cx,cz)=>[x+width/2+(cz-centerZ)*scale,y+height/2+(cx-centerX)*scale]
  const point=([cx,cz])=>xy(cx,cz).map(f).join(',')
  function dot(p,r,fill,stroke,width){
    const [a,b]=xy(p.x,p.z)
    return '<circle cx="'+f(a)+'" cy="'+f(b)+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'"/>'
  }
  let art='<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" fill="'+light+'"/>'
  for(const kind of ['fairway','tee','green','bunker'])
    for(const g of geometry.filter(v=>v.kind===kind))
      art+='<polygon points="'+g.local_m.map(point).join(' ')+'" fill="'+surfaces[kind]+'" stroke="#899576" stroke-width=".8"/>'
  for(const k of active){
    for(const shot of traces[k]){
      const coords=shot.samples.filter((p,i)=>i===0||i===shot.samples.length-1||i%4===0).map(p=>point([p.x,p.z]))
      art+='<polyline points="'+coords.join(' ')+'" fill="none" stroke="'+colors[k]+'" stroke-linecap="round" stroke-width="2.7" '+(k===1?'stroke-dasharray="6 3"':'')+'/>'
      if(shot.firstLanding)art+=dot(shot.firstLanding,3.1,paper,colors[k],1.6)
      if(shot.club!=='Putter')art+=dot(shot.end,3.5,colors[k],paper,1.4)
    }
  }
  art+=dot(tee,4,ink,paper,1.2)+dot(pin,4.4,ink,paper,1.4)
  if(active.includes(2))art+=dot(routes[2].start,4.1,colors[2],paper,1.4)
  return '<defs><clipPath id="'+id+'"><rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="6"/></clipPath></defs><g clip-path="url(#'+id+')">'+art+'</g>'
}
const text=(x,y,content,size=16,weight=400,color=ink)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'">'+content+'</text>'
let output='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 770" font-family="DejaVu Sans,Arial,sans-serif"><title>Prince’s 7 · three simulated routes</title><rect width="1200" height="770" fill="'+paper+'"/>'
output+=text(30,49,'Prince’s 7 · Richmond Park',31,700)+text(30,80,'Simulated shot paths on the 391.27 m surveyed tee-to-pin line',18)
output+=plot({x:30,y:109,width:1140,height:254,centerX:0,centerZ:195.5,scale:2.70,id:'full',active:[0,1]})
output+=text(37,389,'●   Tee and cup',15)+text(234,389,'○   First ground contact',15)+text(502,389,'●   Final lie',15,400,'#A6421D')+text(737,389,'Solid   Dry',15,700,colors[0])+text(946,389,'Dashed   Wet + wind',15,700,colors[1])
output+=text(30,446,'The two approaches',23,700)+text(620,446,'Greenside bunker recovery',23,700)
output+=plot({x:30,y:463,width:554,height:215,centerX:-3.8,centerZ:383,scale:8.2,id:'approach',active:[0,1]})
output+=plot({x:620,y:463,width:550,height:215,centerX:-4.8,centerZ:384,scale:9.3,id:'sand',active:[2]})
output+=text(30,705,'Dry 7 iron and wet 5 iron reach the green.',16)+text(620,705,'16.30 m wedge carry, followed by a holed putt.',16)
output+=text(30,746,'Geometry © OpenStreetMap contributors · Elevation Environment Agency · Shot model from Putt Putt Give',13,400,'#516254')+'</svg>'
process.stdout.write(output+'\n')
