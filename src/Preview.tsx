import {BatteryFull, Download, ImagePlus, LayoutGrid, Maximize, Minus, Moon, Plus, Smartphone, Sun, Tablet, Trash2, Wifi, X} from 'lucide-react';
import {useEffect, useRef, useState, type DragEvent} from 'react';
import {toPng} from 'html-to-image';
import {download, message, sizes, type Family, type RunResult} from './api';
import {desktop} from './desktop-bridge';
import {Widget, type WidgetNode} from './widget';
import {deviceProfile, devices, openPlacements, placementsFor, widgetSizeFor,
  type DeviceId, type DeviceProfile, type PlacedWidget, type Placement} from '../shared/placement.mjs';
import './preview.css';

const defaultDevice:DeviceId='iphone-15';
const tabletDevice:DeviceId='ipad-pro-11';
const homeFamilies=['small','medium','large','extraLarge'] as const;
const lockFamilies=['accessoryCircular','accessoryRectangular','accessoryInline'] as const;

export interface PreviewRenderContext {widgetKey:string; family:Family; device:DeviceId; dark:boolean; demo:boolean}
interface Pin extends PlacedWidget {
  context:PreviewRenderContext;
  node:WidgetNode;
  name:string;
}
interface PreviewProps {
  family:Family; setFamily:(value:Family)=>void; dark:boolean; setDark:(value:boolean)=>void; result:RunResult|null;
  running:boolean; demo:boolean; name:string; notify:(value:string)=>void;
  widgetKey?:string; device?:DeviceId; setDevice?:(value:DeviceId)=>void; renderContext?:PreviewRenderContext|null;
}

function sameContext(left:PreviewRenderContext,right:PreviewRenderContext) {
  return left.widgetKey===right.widgetKey&&left.family===right.family&&left.device===right.device&&
    left.dark===right.dark&&left.demo===right.demo;
}

function frameClass(family:Family,dark:boolean,node?:WidgetNode|null) {
  const lock=family.startsWith('accessory');
  const inline=family==='accessoryInline';
  return ['widget-frame',lock&&'lock-widget',inline&&'inline-widget',family==='accessoryCircular'&&'circular',
    lock&&!inline&&node?.addAccessoryWidgetBackground&&'accessory-background',dark&&'dark-widget'].filter(Boolean).join(' ');
}

function DeviceChrome({profile,lock}:{profile:DeviceProfile;lock:boolean}) {
  return <div className="device-chrome" aria-hidden="true">
    {profile.camera!=='none'&&<span className={'device-camera device-camera-'+profile.camera}/>}
    <span className="device-bottom"/>
    <span className="device-status-icons"><Wifi size={16}/><BatteryFull size={21}/></span>
    {lock?<span className="lock-time" style={{top:profile.lockTop}}>9:41</span>:<>
      <span className="device-status-time">9:41</span>
      <div className="home-dock">{Array.from({length:profile.kind==='tablet'?6:4},(_,index)=><span key={index}/>)}</div>
    </>}
  </div>;
}

export function Preview({family,setFamily,dark,setDark,result,running,demo,name,notify,
  widgetKey=name,device,setDevice,renderContext}:PreviewProps) {
  const [uncontrolledDevice,setUncontrolledDevice]=useState<DeviceId>(defaultDevice);
  const [zoom,setZoom]=useState(1);
  const [view,setView]=useState<'screen'|'widget'>('screen');
  const [positions,setPositions]=useState<Record<string,string>>({});
  const [pages,setPages]=useState<Partial<Record<DeviceId,Pin[]>>>({});
  const [selection,setSelection]=useState<{widgetKey:string;device:DeviceId;pin:string}|null>(null);
  const [dragging,setDragging]=useState<string|null>(null);
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  const [area,setArea]=useState({width:380,height:290});
  const [wallpaper,setWallpaper]=useState('');
  const frame=useRef<HTMLDivElement>(null);
  const stage=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const widget=result?.widget;
  const configuredDevice=deviceProfile(device??uncontrolledDevice);
  const profile=widgetSizeFor(family,configuredDevice.id)?configuredDevice:deviceProfile(tabletDevice);
  const profileId=profile.id;
  const lock=family.startsWith('accessory');
  const onScreen=view==='screen';
  const home=onScreen&&!lock;
  const currentContext={widgetKey,family,device:profileId,dark,demo};
  const inferredRender=useRef<{node:WidgetNode;context:PreviewRenderContext}|null>(null);
  if(widget&&inferredRender.current?.node!==widget) inferredRender.current={node:widget,context:currentContext};
  const successfulRender=renderContext===undefined?inferredRender.current?.context:renderContext;
  const canPlace=Boolean(widget&&successfulRender&&sameContext(successfulRender,currentContext)&&!running);

  const pins=pages[profileId]??[];
  const activePin=home&&selection?.widgetKey===widgetKey&&selection.device===profileId
    ? pins.find(pin=>pin.id===selection.pin) : undefined;
  const activeFamily=activePin?.family??family;
  const activeName=activePin?.name??name;
  const activeWidget=activePin?.node??widget;
  const size=widgetSizeFor(activeFamily,profileId)??sizes[activeFamily];
  const bounds=onScreen?profile:size;
  const fit=Math.min(1,Math.max(0.06,(area.width-26)/bounds.width),Math.max(0.06,(area.height-40)/bounds.height));
  const scale=zoom*fit;
  const positionKey=`${profileId}/${family}`;
  const freeSlots=openPlacements(family,profileId,pins);
  const currentSlots=lock?placementsFor(family,profileId):freeSlots;
  const currentPosition=currentSlots.find(slot=>slot.id===positions[positionKey])??currentSlots[0];
  const moveSlots=activePin?openPlacements(activePin.family,profileId,pins,activePin.id):currentSlots;
  const draggedPin=pins.find(pin=>pin.id===dragging);
  const dropSlots=draggedPin?openPlacements(draggedPin.family,profileId,pins,draggedPin.id):[];
  const chosenPosition=activePin?.slot??currentPosition?.id??'';
  const showCurrent=!home||(!activePin&&Boolean(currentPosition));
  const demoVisible=(showCurrent&&(successfulRender?.demo??demo))||(home&&pins.some(pin=>pin.context.demo));

  useEffect(()=>{
    const view=stage.current;
    if(!view) return;
    const observer=new ResizeObserver(([entry])=>setArea({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(view);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>()=>{if(wallpaper) URL.revokeObjectURL(wallpaper);},[wallpaper]);
  useEffect(()=>{
    if(!widget||!successfulRender||successfulRender.widgetKey!==widgetKey||result?.error) return;
    const {device:deviceId}=successfulRender;
    setPages(previous=>{
      const current=previous[deviceId];
      if(!current?.some(pin=>sameContext(pin.context,successfulRender)&&(pin.node!==widget||pin.name!==name))) return previous;
      return {...previous,[deviceId]:current.map(pin=>sameContext(pin.context,successfulRender)?{...pin,node:widget,name}:pin)};
    });
  },[widget,successfulRender,widgetKey,result?.error,name]);

  function chooseDevice(id:DeviceId) {
    if(setDevice) setDevice(id);
    else setUncontrolledDevice(id);
    if(!widgetSizeFor(family,id)) setFamily('large');
  }

  function chooseFamily(value:Family) {
    setSelection(null);
    if(!widgetSizeFor(value,profileId)) chooseDevice(tabletDevice);
    setFamily(value);
  }

  function placeWidget() {
    if(!canPlace||!widget||!currentPosition) return;
    const pin:Pin={id:crypto.randomUUID(),context:currentContext,family,slot:currentPosition.id,node:widget,name};
    setPages(previous=>({...previous,[profileId]:[...(previous[profileId]??[]),pin]}));
    setSelection({widgetKey,device:profileId,pin:pin.id});
  }

  function movePin(pin:Pin,slot:string) {
    setPages(previous=>{
      const current=previous[profileId]??[];
      if(!openPlacements(pin.family,profileId,current,pin.id).some(position=>position.id===slot)) return previous;
      return {...previous,[profileId]:current.map(item=>item.id===pin.id?{...item,slot}:item)};
    });
  }

  function removePin(pin:Pin) {
    setPages(previous=>({...previous,[profileId]:(previous[profileId]??[]).filter(item=>item.id!==pin.id)}));
    setSelection(null);
  }

  function endDrag() {
    setDragging(null);
    setDropTarget(null);
  }

  function dragPosition(event:DragEvent<HTMLDivElement>):Placement|undefined {
    if(!draggedPin||!dropSlots.length) return undefined;
    event.preventDefault();
    const rect=event.currentTarget.getBoundingClientRect();
    const dimensions=widgetSizeFor(draggedPin.family,profileId);
    if(!dimensions) return undefined;
    const x=(event.clientX-rect.left)/scale-dimensions.width/2;
    const y=(event.clientY-rect.top)/scale-dimensions.height/2;
    return dropSlots.reduce((best,slot)=>Math.hypot(slot.x-x,slot.y-y)<Math.hypot(best.x-x,best.y-y)?slot:best);
  }

  async function savePNG() {
    if(!frame.current||!activeWidget) return;
    try {
      const url=await toPng(frame.current,{pixelRatio:3,skipFonts:true,style:{transform:'none',boxShadow:'none',outline:'none',margin:'0'}});
      const fileName=activeName.replace(/\.js$/i,'')+'-'+activeFamily+'.png';
      if(desktop) {
        if(!await desktop.savePng({name:fileName,dataUrl:url})) return;
      } else download(url,fileName);
      notify('Widget PNG exported');
    } catch(error) {notify('PNG export failed: '+message(error));}
  }

  const DeviceIcon=profile.kind==='tablet'?Tablet:Smartphone;
  return <section className="preview pane" aria-label="Widget preview">
    <div className="pane-heading">
      <div className="section-title"><h2>Preview</h2>{demoVisible&&<span className="demo-badge">Demo data</span>}</div>
      <div className="flex-row">
        <button className="icon-btn" type="button" title="Choose wallpaper" aria-label="Choose wallpaper" onClick={()=>input.current?.click()}><ImagePlus size={17}/></button>
        {wallpaper&&<button className="icon-btn" type="button" title="Remove wallpaper" aria-label="Remove wallpaper" onClick={()=>setWallpaper('')}><X size={15}/></button>}
        <button className="button secondary png-button" type="button" title="Export PNG" aria-label="Export PNG" disabled={!activeWidget||!showCurrent&&!activePin} onClick={()=>void savePNG()}><Download size={16}/><span>PNG</span></button>
      </div>
    </div>
    <div className="preview-options device-options">
      <div className="device-select"><DeviceIcon size={15}/><select aria-label="Preview device" value={profileId} onChange={event=>chooseDevice(event.target.value as DeviceId)}>
        {devices.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </select></div>
      <select aria-label="Widget size" value={family} onChange={event=>chooseFamily(event.target.value as Family)}>
        <optgroup label="Home Screen">{homeFamilies.map(item=><option key={item} value={item}>{sizes[item].label}</option>)}</optgroup>
        <optgroup label="Lock Screen">{lockFamilies.map(item=><option key={item} value={item}>{sizes[item].label}</option>)}</optgroup>
      </select>
      <div className="segmented" aria-label="Preview appearance">
        <button type="button" className={!dark?'selected':''} aria-label="Light preview" title="Light preview" aria-pressed={!dark} onClick={()=>setDark(false)}><Sun size={15}/></button>
        <button type="button" className={dark?'selected':''} aria-label="Dark preview" title="Dark preview" aria-pressed={dark} onClick={()=>setDark(true)}><Moon size={14}/></button>
      </div>
    </div>
    <div className="preview-mode">
      <div className="segmented view-switch" aria-label="Preview view">
        <button type="button" className={onScreen?'selected':''} aria-pressed={onScreen} onClick={()=>setView('screen')}>On screen</button>
        <button type="button" className={!onScreen?'selected':''} aria-pressed={!onScreen} onClick={()=>setView('widget')}>Widget only</button>
      </div>
      {home&&<button className="button secondary place-widget" type="button" disabled={!canPlace||!freeSlots.length} title={freeSlots.length?'Place the current widget on this Home Screen':'No space for this widget size'} onClick={placeWidget}><Plus size={15}/>Place widget</button>}
      {onScreen&&lock&&currentSlots.length>1&&<select aria-label="Widget position" value={chosenPosition} onChange={event=>setPositions(old=>({...old,[positionKey]:event.target.value}))}>
        {currentSlots.map(slot=><option key={slot.id} value={slot.id}>{slot.label}</option>)}
      </select>}
    </div>
    {home&&(pins.length>0||moveSlots.length>1)&&<div className="preview-mode placement-controls">
      {pins.length>0&&<select aria-label="Selected Home Screen widget" value={activePin?.id??''} onChange={event=>setSelection({widgetKey,device:profileId,pin:event.target.value})}>
        <option value="">Current widget</option>
        {pins.map(pin=><option key={pin.id} value={pin.id}>{pin.name.replace(/\.js$/i,'')} · {sizes[pin.family].label} · {placementsFor(pin.family,profileId).find(slot=>slot.id===pin.slot)?.label}{pin.context.demo?' · Demo':''}</option>)}
      </select>}
      {moveSlots.length>0&&<select aria-label="Widget position" value={chosenPosition} onChange={event=>{
        if(activePin) movePin(activePin,event.target.value);
        else setPositions(old=>({...old,[positionKey]:event.target.value}));
      }}>
        {moveSlots.map(slot=><option key={slot.id} value={slot.id}>{slot.label}</option>)}
      </select>}
      {activePin&&<button type="button" className="icon-btn" title="Remove widget from Home Screen" aria-label="Remove widget from Home Screen" onClick={()=>removePin(activePin)}><Trash2 size={15}/></button>}
    </div>}
    <div className={'stage '+(dark?'stage-dark':'')} ref={stage}>
      <div className="stage-scroll">
        <div className="stage-content" style={{minWidth:Math.max(area.width,bounds.width*scale+24),minHeight:Math.max(area.height,bounds.height*scale+40)}}>
          <div className="widget-slot" style={{width:bounds.width*scale,height:bounds.height*scale}}>
            <div className={'preview-surface'+(onScreen?' device-display device-'+profile.kind:'')+(dark?' dimmed':'')}
              style={{width:bounds.width,height:bounds.height,transform:'scale('+scale+')',backgroundImage:wallpaper?'url('+wallpaper+')':undefined}}
              data-device-display={onScreen?true:undefined} data-preview-device={profileId}
              onDragOver={event=>{const target=dragPosition(event); if(target){event.dataTransfer.dropEffect='move';setDropTarget(target.id);}}}
              onDrop={event=>{const target=dragPosition(event);if(target&&draggedPin) movePin(draggedPin,target.id);endDrag();}}>
              {onScreen&&<DeviceChrome profile={profile} lock={lock}/>}
              {showCurrent&&<div ref={activePin?undefined:frame} data-widget-frame className={frameClass(family,dark,widget)}
                style={{left:onScreen?currentPosition?.x??0:0,top:onScreen?currentPosition?.y??0:0,width:size.width,height:size.height}}>
                {widget?<Widget node={widget} inline={family==='accessoryInline'}/>:<div className="no-widget">{family!=='accessoryInline'&&<LayoutGrid size={21}/>}<span>{running?'Running…':'No widget to preview'}</span></div>}
              </div>}
              {home&&pins.map(pin=>{
                const position=placementsFor(pin.family,profileId).find(slot=>slot.id===pin.slot);
                const dimensions=widgetSizeFor(pin.family,profileId);
                const selected=pin.id===activePin?.id;
                if(!position||!dimensions) return null;
                return <div key={pin.id} ref={selected?frame:undefined} data-widget-frame data-home-pin={pin.id}
                  className={frameClass(pin.family,pin.context.dark,pin.node)+' home-pin'+(selected?' selected':'')}
                  style={{left:position.x,top:position.y,width:dimensions.width,height:dimensions.height}}
                  draggable tabIndex={0} role="group" aria-label={`${pin.name} · ${position.label}${pin.context.demo?' · Demo data':''}`}
                  onClick={()=>setSelection({widgetKey,device:profileId,pin:pin.id})}
                  onFocus={()=>setSelection({widgetKey,device:profileId,pin:pin.id})}
                  onDragStart={event=>{event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',pin.id);setDragging(pin.id);setSelection({widgetKey,device:profileId,pin:pin.id});}}
                  onDragEnd={endDrag}>
                  <Widget node={pin.node}/>
                </div>;
              })}
              {home&&draggedPin&&dropSlots.map(slot=>{
                const dimensions=widgetSizeFor(draggedPin.family,profileId);
                return dimensions&&<span key={slot.id} className={'home-drop'+(dropTarget===slot.id?' active':'')} aria-hidden="true"
                  style={{left:slot.x,top:slot.y,width:dimensions.width,height:dimensions.height}}/>;
              })}
            </div>
          </div>
          <div className={'stage-measure'+(size.width*scale<122?' narrow':'')} style={{width:size.width*scale}}><span>{size.width} × {size.height} pt</span></div>
        </div>
      </div>
    </div>
    <div className="preview-footer">
      <span className="preview-info" title={lock?'Lock Screen tint and positions are approximated':'Home Screen positions approximate the default device grid'}>
        {!onScreen?'Widget only':lock?'Lock Screen':pins.length?`Home Screen · ${pins.length} placed`:'Home Screen'}
      </span>
      <div className="zoom">
        <button type="button" className="icon-btn" aria-label="Zoom out" disabled={zoom<=0.5} onClick={()=>setZoom(Math.max(0.5,+(zoom-0.1).toFixed(2)))}><Minus size={14}/></button>
        <output title="Zoom relative to fit">{Math.round(zoom*100)}%</output>
        <button type="button" className="icon-btn" aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(Math.min(2,+(zoom+0.1).toFixed(2)))}><Plus size={14}/></button>
        <button type="button" className="icon-btn fit" aria-label="Fit to canvas" title="Fit to canvas" onClick={()=>setZoom(1)}><Maximize size={13}/></button>
      </div>
    </div>
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" onChange={event=>{
      const file=event.target.files?.[0];
      if(file) {
        if(!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type)||file.size>20*1024*1024) notify('Choose a PNG, JPEG, GIF, WebP or AVIF under 20 MB');
        else setWallpaper(URL.createObjectURL(file));
      }
      event.target.value='';
    }}/>
  </section>;
}
