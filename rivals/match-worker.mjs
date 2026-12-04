import {playRivalMatch} from './match.mjs';
self.onmessage=({data})=>{
  try{self.postMessage({id:data.id,match:playRivalMatch(data)});}
  catch(error){self.postMessage({id:data.id,error:error.message});}
};
