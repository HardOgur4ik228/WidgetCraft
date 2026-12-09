export const iphone15 = {width:393,height:852};

const dimensions = (width,height=width) => Object.freeze({width,height});

function profile(id,label,kind,width,height,scale,camera,top,step,lockTop,accessoryTop,home,accessories) {
  const [small,medium,large,extraLarge]=home;
  const [circle,rectangle,inline]=accessories;
  return Object.freeze({id,label,kind,width,height,scale,camera,top,step,lockTop,accessoryTop,
    sizes:Object.freeze({small:dimensions(small),medium:dimensions(medium,small),large:dimensions(medium,large),
      ...(extraLarge ? {extraLarge:dimensions(extraLarge,large)} : {}),
      accessoryCircular:dimensions(circle),accessoryRectangular:dimensions(rectangle,circle),accessoryInline:dimensions(inline,26)})});
}

// Device widget dimensions follow the Apple HIG. Placement coordinates approximate the default grid.
export const devices = Object.freeze([
  profile('iphone-15','iPhone 15','phone',393,852,3,'island',80,196,173,280,[158,338,354],[72,160,234]),
  profile('iphone-se','iPhone SE (3rd gen)','phone',375,667,2,'none',46,176,120,222,[148,321,324],[68,153,225]),
  profile('iphone-15-pro-max','iPhone 15 Pro Max','phone',430,932,3,'island',92,212,190,298,[170,364,382],[76,172,257]),
  profile('ipad-pro-11','iPad Pro 11″ (4th gen)','tablet',834,1194,2,'dot',115,164,203,326,[136,300,300,628],[72,160,234]),
  profile('ipad-pro-129','iPad Pro 12.9″ (6th gen)','tablet',1024,1366,2,'dot',140,196,221,348,[160,356,356,748],[76,172,257]),
]);

export function deviceProfile(id) {
  return devices.find(device=>device.id===id) ?? devices[0];
}

export function widgetSizeFor(family,device) {
  return Object.hasOwn(deviceProfile(device).sizes,family) ? deviceProfile(device).sizes[family] : undefined;
}

const rowNames = ['Top','Middle','Bottom'];
const slot = (id,label,x,y) => ({id,label,x,y});

export function placementsFor(family,id) {
  const device=deviceProfile(id);
  const {width,sizes,top,step,lockTop,accessoryTop}=device;
  if(family==='accessoryInline') {
    return [slot('above-clock','Above clock',(width-sizes.accessoryInline.width)/2,lockTop-34)];
  }
  if(family==='accessoryCircular' || family==='accessoryRectangular') {
    const circle=sizes.accessoryCircular.width;
    const rectangle=sizes.accessoryRectangular.width;
    const stride=rectangle-circle;
    const left=(width-rectangle*2-(stride-circle))/2;
    const columns=family==='accessoryCircular' ? [0,1,2,3] : [0,2];
    return columns.map((column,index)=>slot(`lock-${column+1}`,
      family==='accessoryCircular' ? `Slot ${index+1}` : index===0 ? 'Left' : 'Right',left+column*stride,accessoryTop));
  }

  if(!['small','medium','large','extraLarge'].includes(family) || !Object.hasOwn(sizes,family)) return [];
  const gridWidth=sizes.extraLarge?.width ?? sizes.medium.width;
  const left=(width-gridWidth)/2;
  const columnGap=(gridWidth-(device.kind==='tablet'?4:2)*sizes.small.width)/(device.kind==='tablet'?3:1);
  const tablet=device.kind==='tablet';
  const columns=family==='small' ? (tablet?[0,1,2,3]:[0,1]) : tablet&&family!=='extraLarge' ? [0,2] : [0];
  const rowCount=family==='large'||family==='extraLarge' ? (tablet?3:2) : (tablet?4:3);
  return Array.from({length:rowCount},(_,row)=>{
    const rowName=tablet?`Row ${row+1}`:rowNames[row];
    return columns.map(column=>{
      const side=tablet&&family==='small' ? `column ${column+1}` : column===0?'left':'right';
      return slot(`row-${row+1}-col-${column+1}`,columns.length===1 ? rowName : `${rowName} ${side}`,
        left+column*(sizes.small.width+columnGap),top+row*step);
    });
  }).flat();
}

export function openPlacements(family,device,items,except) {
  const size=widgetSizeFor(family,device);
  if(!size) return [];
  const occupied=items.filter(item=>item.id!==except).flatMap(item=>{
    const position=placementsFor(item.family,device).find(slot=>slot.id===item.slot);
    const size=widgetSizeFor(item.family,device);
    return position && size ? [{...position,...size}] : [];
  });
  return placementsFor(family,device).filter(slot=>occupied.every(rect=>
    slot.x+size.width<=rect.x || rect.x+rect.width<=slot.x ||
    slot.y+size.height<=rect.y || rect.y+rect.height<=slot.y));
}
