export const courseArtwork=[
 {uniform:'turfRelief',unit:11,file:'estate-turf-relief.png',url:new URL('../assets/estate-turf-relief.png',import.meta.url).href,neutral:[124,128,128,255],repeat:true},
 {uniform:'skyAtlas',unit:0,file:'sky.webp',url: new URL('../assets/sky.webp',import.meta.url).href,neutral:[169,194,214,255]},
 {uniform:'branchAtlas',unit:5,file:'boughs.webp',url:new URL('../assets/boughs.webp',import.meta.url).href,neutral:[0,0,0,0]},
 {uniform:'cloudAtlas',unit:4,file:'clouds.webp',url:new URL('../assets/clouds.webp',import.meta.url).href,neutral:[163,174,181,255]},
 {uniform:'plantAtlas',unit:1,file:'plants.webp',url: new URL('../assets/plants.webp',import.meta.url).href,neutral:[0,0,0,0]},
 {uniform:'materialAtlas',unit:3,file:'materials.webp',url: new URL('../assets/materials.webp',import.meta.url).href,neutral:[128,128,128,255]},
]
export function uploadCourseArtwork(gl,program){
 return Promise.all(courseArtwork.map(({uniform,unit,url,neutral,repeat})=>{
  const texture=gl.createTexture()
  function bind(){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture)}
  bind()
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(neutral))
  gl.uniform1i(gl.getUniformLocation(program,uniform),unit)
  return new Promise((resolve,reject)=>{
   const image=new Image()
   image.onload=()=>{
    bind()
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    const filter=gl.getExtension('EXT_texture_filter_anisotropic')
    if(filter)gl.texParameterf(gl.TEXTURE_2D,filter.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(repeat?8:4,gl.getParameter(filter.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    resolve()
   }
   image.onerror=()=>reject(new Error('Course artwork could not be decoded: '+uniform))
   image.src=url
  })
 }))
}
