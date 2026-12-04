import {rankMatch} from './match.mjs';

const relative=n=>n===0?'E':n>0?'+'+n:String(n);
// A host can mount this into its pause or results panel. Opening a shot history is optional.
export function renderMatchScorecard(host,match,player){
  const doc=host.ownerDocument;
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const table=el('table');table.append(el('caption','Sativa Cup · Prince’s 8 · Par '+match.par));
  const head=el('thead'),headRow=el('tr');
  for(const label of ['Place','Golfer','Strokes','To par']){const th=el('th',label);th.scope='col';headRow.append(th);}
  head.append(headRow);table.append(head);const body=el('tbody');
  for(const row of rankMatch(match,player)){
    const tr=el('tr'),name=el('th',row.name);name.scope='row';
    const status=row.holed?String(row.strokes):row.id==='player'?'Playing':'Unfinished';
    tr.append(el('td',row.place===null?'—':String(row.place)),name,el('td',status),el('td',row.scoreToPar===null?'—':relative(row.scoreToPar)));body.append(tr);
  }
  table.append(body);
  const details=el('details');details.append(el('summary','Rival shot cards'));
  for(const cpu of match.competitors){
    details.append(el('h4',cpu.name));const list=el('ol');
    for(const shot of cpu.shots){const item=el('li',shot.club+' from '+shot.startLie.toLowerCase()+' · '+(shot.penalty?shot.penaltyReason+', stroke and distance':shot.status==='Holed'?'Holed':shot.nextLie));item.value=shot.number;list.append(item);}
    details.append(list);
  }
  host.replaceChildren(table,details);
}
