"""Rebuild the Prince's 7 staging layer from the archived Richmond OSM and EA source files.
Usage: python3 derive.py PATH/TO/richmond/source  (GDAL/PROJ and NumPy)
"""
import argparse
import base64
from hashlib import sha256
import json
import math
from pathlib import Path
import xml.etree.ElementTree as XML
import numpy as np
from urllib.parse import urlencode
from osgeo import gdal, osr
gdal.UseExceptions();osr.UseExceptions()
root=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("source",type=Path);args=parser.parse_args()
xml=args.source/"site.xml"; terrain=args.source/"terrain.tif"
verified={"site.xml":"5d7ae5d3ea5c527ee7cb50f12fbfd84cac443ad638682753c26c3ab0a4933fc2","terrain.tif":"d352bb3582e6c547a3561d19c25d35744366d1bb116a5a593e3d404b6ca1caf6"}
for f in [xml,terrain]:
    if sha256(f.read_bytes()).hexdigest()!=verified[f.name]:raise ValueError("Different input archive: "+f.name)
def js(obj):return json.dumps(obj,separators=(",",":"),ensure_ascii=False)
def save(name,obj):(root/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n")
def tags(o):return {t.get("k"):t.get("v") for t in o.findall("tag")}
def ref(n):
 s=osr.SpatialReference();s.ImportFromEPSG(n);s.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER);return s
# Pin the same transformation as the existing Richmond archive. GDAL may select a
# different high-accuracy grid automatically on another computer if OSTN15 is present.
operation=osr.CoordinateTransformationOptions()
operation.SetOperation(
    '+proj=pipeline +step +proj=axisswap +order=2,1 '
    '+step +proj=unitconvert +xy_in=deg +xy_out=rad '
    '+step +proj=push +v_3 +step +proj=cart +ellps=WGS84 '
    '+step +inv +proj=helmert +x=446.448 +y=-125.157 +z=542.06 '
    '+rx=0.15 +ry=0.247 +rz=0.842 +s=-20.489 +convention=position_vector '
    '+step +inv +proj=cart +ellps=airy +step +proj=pop +v_3 '
    '+step +proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 '
    '+x_0=400000 +y_0=-100000 +ellps=airy')
transform=osr.CreateCoordinateTransformation(ref(4326),ref(27700),operation)
osm=XML.parse(xml);nodes={int(e.get("id")):e for e in osm.findall("node")};ways={int(w.get("id")):w for w in osm.findall("way")}
kind={793278529:"tee",793278530:"tee",793278531:"tee",793278532:"fairway",793278533:"green",793278534:"bunker",793278535:"bunker",793278537:"hole"}
features=[];geos=[];cache={}
def project(way):
 refs=[int(nd.get("ref")) for nd in way.findall("nd")]
 ll=[(float(nodes[i].get("lon")),float(nodes[i].get("lat"))) for i in refs]
 projected=np.array([transform.TransformPoint(lon,lat)[:2] for lon,lat in ll])
 return refs,ll,projected
hole=ways[793278537];refs,ll,route=project(hole); tee=route[0];pin=route[-1];forward=(pin-tee)/np.linalg.norm(pin-tee);right=np.array([forward[1],-forward[0]])
def local(pts):return np.column_stack(((pts-tee)@right,(pts-tee)@forward))
def coordinates(points):return np.round(points,4).tolist()
for id,k in kind.items():
 w=ways[id];assert tags(w)["golf"]==k
 ids,lonlat,pts=project(w)
 meta={"osm_way":id,"version":int(w.get('version')),"edited_utc":w.get('timestamp'),"kind":k}
 features.append({**meta,"local_m":coordinates(local(pts))})
 geometry={"type":"LineString","coordinates":lonlat} if k=="hole" else {"type":"Polygon","coordinates":[lonlat]}
 geos.append({"type":"Feature","properties":{**meta,"tags":tags(w),"node_refs":ids},"geometry":geometry})
save('prince7-osm.geojson',{"type":"FeatureCollection","name":"Richmond Park Prince’s 7","attribution":"© OpenStreetMap contributors, ODbL 1.0","features":geos})
ds=gdal.Open(str(terrain));geo=ds.GetGeoTransform();assert geo[1:3]==(1.,0.) and geo[4:]==(0.,-1.) and ds.GetSpatialRef().GetAuthorityCode(None)=="27700"
band=ds.GetRasterBand(1); full=band.ReadAsArray();nodata=band.GetNoDataValue()
length=float(np.linalg.norm(pin-tee));bounds={"minX":-62,"maxX":62,"minZ":-24,"maxZ":math.ceil(length)+34}
for f in features:
 p=np.array(f['local_m']);assert (p[:,0]>=bounds['minX']).all() and (p[:,0]<=bounds['maxX']).all() and (p[:,1]>=bounds['minZ']).all() and (p[:,1]<=bounds['maxZ']).all()
corners=np.array([tee+x*right+z*forward for x in [bounds["minX"],bounds["maxX"]] for z in [bounds["minZ"],bounds["maxZ"]]])
# Keep native 1 m cells in BNG. Add two pixels on each side so bilinear/gradient samples
# are well supported at all four corners of the declared gameplay corridor.
col0=math.floor(corners[:,0].min()-geo[0])-2; col1=math.ceil(corners[:,0].max()-geo[0])+2
row0=math.floor(geo[3]-corners[:,1].max())-2; row1=math.ceil(geo[3]-corners[:,1].min())+2
assert 0<=col0<col1<=ds.RasterXSize and 0<=row0<row1<=ds.RasterYSize
arr=full[row0:row1,col0:col1];assert np.isfinite(arr).all() and not (arr==nodata).any()
cm=np.rint(arr.astype(float)*100);assert abs(cm).max()<32767
cm=cm.astype('<i2');rows,cols=cm.shape
west,north=geo[0]+col0+.5,geo[3]-row0-.5
def sample(grid,firstX,firstY,e,n):
 x=e-firstX;y=firstY-n;i=int(np.floor(x));j=int(np.floor(y)); fx=x-i;fy=y-j
 assert i>=0 and j>=0 and i<grid.shape[1]-1 and j<grid.shape[0]-1
 return float((1-fy)*((1-fx)*grid[j,i]+fx*grid[j,i+1])+fy*((1-fx)*grid[j+1,i]+fx*grid[j+1,i+1]))
seen=[]
for zz in np.linspace(bounds['minZ'],bounds['maxZ'],189):
 for xx in np.linspace(bounds['minX'],bounds['maxX'],55):
  e,n=tee+xx*right+zz*forward
  seen.append(sample(cm,west,north,e,n)/100-sample(full,geo[0]+.5,geo[3]-.5,e,n))
seen=np.array(seen)
srcZ=lambda p:sample(full,geo[0]+.5,geo[3]-.5,*p)
deg=lambda p:180/math.pi*p
lat1,lat2=map(math.radians,[ll[0][1],ll[-1][1]]);dl=math.radians(ll[-1][0]-ll[0][0])
az=(deg(math.atan2(math.sin(dl)*math.cos(lat2),math.cos(lat1)*math.sin(lat2)-math.sin(lat1)*math.cos(lat2)*math.cos(dl)))+360)%360
data={"geometry":features,"frame":{"teeEN":tee.tolist(),"right":right.tolist(),"forward":forward.tolist(),"length":length,
"routeLength":float(np.linalg.norm(np.diff(route,axis=0),axis=1).sum()),"trueBearingDegrees":az,"gridBearingDegrees":deg(math.atan2(forward[0],forward[1]))%360,"teeWGS84":ll[0],"pinWGS84":ll[-1]},
"bounds":bounds,"elevation":{"grid":"native BNG E/N, 1 m posting","width":cols,"height":rows,"centerWest":west,"centerNorth":north,"cmBase64":base64.b64encode(cm.tobytes()).decode()}}
(root/'prince7-data.mjs').write_text("// Derived data. Rebuild with derive.py. Credits and terms in SOURCES.md.\nexport const data="+js(data)+"\n")
provenance={"venue":"Richmond Park Golf Club","course":"Prince’s","hole":7,"official_scorecard":"https://www.richmondparkgolfclub.org.uk/the-courses-updated/","cards":{"white":{"yards":430,"par":4,"strokeIndex":1},"yellow":{"yards":409,"par":4,"strokeIndex":1},"red":{"yards":403,"par":5,"strokeIndex":7}},
"hole_way":793278537,"course_tags":tags(hole),"centreline_nodes":refs,"tee_node_tags":tags(nodes[refs[0]]),"pin_node_tags":tags(nodes[refs[-1]]),"frame":data['frame'],"teeElevationODN":srcZ(tee),"pinElevationODN":srcZ(pin),
"vector_snapshot_url":"https://api.openstreetmap.org/api/0.6/map?bbox=-0.258,51.444,-0.243,51.454","ea_dataset":"https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc",
"spatial_reference":"EPSG:27700 planar metres, heights relative to Ordnance Datum Newlyn","transformer":"OSGeo GDAL "+gdal.VersionInfo('RELEASE_NAME')+" / inverse EPSG:1314 + EPSG:19916, source traditional longitude/latitude axis order, stated operation accuracy 2 m",
"source_hashes_sha256":verified,"bounds_local_m":bounds,"native_window":{"xoff":col0,"yoff":row0,"columns":cols,"rows":rows,"native_posting_m":1,"valid_cells":int(cm.size),"missing_cells":0,
"center_west_e":west,"center_north_n":north,"source_min_elevation_m":float(arr.min()),"source_max_elevation_m":float(arr.max())},
"reconstruction":{"corridor_test_points":len(seen),"native_bilinear_rms_difference_m":float(np.sqrt(np.mean(seen**2))),"max_abs_difference_m":float(np.abs(seen).max()),"sha256_uncompressed_int16_le":sha256(cm.tobytes()).hexdigest(),"note":"Quantisation agreement with the source DTM, not survey accuracy."}}
# Record independent checks from the unpacked, original float32 source. These values
# do not pass through the stored centimetre grid or the JavaScript sampling code.
checkpoints=[(x,z) for x in [-62,0,62] for z in [-24,63.4,127.2,211,316.4,426]]
checkpoints += [(0,0),(0,length),(-11.616,376.355),(15.735,335.844),(5.889,206.684)]
source_at=lambda x,z: srcZ(tee + x*right + z*forward)
checks=[]
for x,z in checkpoints:
    tangent=np.array([source_at(x-.5,z)-source_at(x+.5,z),1,source_at(x,z-.5)-source_at(x,z+.5)])
    checks.append({'x':x,'z':z,'metresODN':source_at(x,z),'normal':(tangent/np.linalg.norm(tangent)).tolist()})
save('source-checks.json',{'basis':'Reference values calculated directly from the archived native float32 GDAL DTM, sampling cell centres.','samples':checks})
provenance['preview_surface_source_sha256']='a91becb161499cf72ea296b9aecda554b10a6b46603da16c5ca1adf1581c886a'
provenance['archive_wcs_urls']={}
for key,service,coverage in [
 ('terrain.tif','lidar-composite-digital-terrain-model-dtm-1m','13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m'),
 ('first-return.tif','lidar-composite-digital-surface-model-first-return-dsm-1m','df4e3ec3-315e-48aa-aaaf-b5ae74d7b2bb__Lidar_Composite_Elevation_FZ_DSM_1m')]:
    query=urlencode([('service','WCS'),('version','2.0.1'),('request','GetCoverage'),('coverageID',coverage),('format','image/tiff'),('subset','E(521200,522150)'),('subset','N(173250,174150)')])
    provenance['archive_wcs_urls'][key]=f'https://environment.data.gov.uk/spatialdata/{service}/wcs?{query}'
save('provenance.json',provenance)
print('wrote',length,provenance["native_window"],provenance["reconstruction"])
