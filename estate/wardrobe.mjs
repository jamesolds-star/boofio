// Linear base tints for the material roles embedded in the estate golfer.
// Colors are applied to skinned clothing only. Patterned weave and hardware remain separate.
const vintageViolet = Object.freeze({shirt:[.42,.15,.54,1],shirt_trim:[.088,.037,.117,1],thread:[.71,.53,.38,1]})
const harvestGold = Object.freeze({shirt:[.89,.59,.20,1],shirt_trim:[.12,.071,.022,1],thread:[.66,.41,.13,1]})
const foundingGreen = Object.freeze({cap:[.65,.93,.63,1],cap_trim:[.56,.38,.12,1],cap_hardware:[.89,.66,.25,1]})
const combinations=new Map()
export function estateWardrobe(worn={}) {
 const name=[worn.hat,worn.outerwear].filter(Boolean).map(id=>id.replaceAll('-','_')).join('__')
 if(!combinations.has(name)){
  const coat=worn.outerwear==='purple-haze'?vintageViolet:worn.outerwear==='acapulco-gold'?harvestGold:{}
  combinations.set(name,{kit:name?name+'.glb':'Boofie_Estate_Golfer.glb',
    factors:{...coat,...(worn.hat==='founding-buds'?foundingGreen:{})}})
 }
 return combinations.get(name)
}
