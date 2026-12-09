export const iphone15 = {width:393,height:852};

const rowNames = ['Top','Middle','Bottom'];
// Standard Home Screen icon layout in logical points. Display Zoom and iOS versions vary.
const homeRows = [80,276,472];
const left = (iphone15.width-338)/2;
const right = iphone15.width-left-158;

export function placementsFor(family) {
  switch(family) {
    case 'small':
      return homeRows.flatMap((y,row)=>[
        {label:rowNames[row]+' left',x:left,y},
        {label:rowNames[row]+' right',x:right,y}
      ]);
    case 'medium':
    case 'large':
      return homeRows.slice(0,family==='large'?2:3).map((y,row)=>({label:rowNames[row],x:left,y}));
    case 'accessoryInline':
      return [{label:'Above clock',x:(iphone15.width-234)/2,y:139}];
    case 'accessoryCircular':
      return [28.5,116.5,204.5,292.5].map((x,column)=>({label:'Slot '+(column+1),x,y:280}));
    case 'accessoryRectangular':
      return [28.5,204.5].map((x,column)=>({label:column===0?'Left':'Right',x,y:280}));
    default:
      return [];
  }
}

