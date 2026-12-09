import { Download, ImagePlus, Maximize, Minus, Moon, Plus, Smartphone, Sun, X, LayoutGrid } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {download,message,sizes,type Family,type RunResult} from './api';
import { Widget } from './widget';
import { iphone15, placementsFor } from '../shared/placement.mjs';

const groups = [
  {label:'iPhone Home Screen',families:['small','medium','large'] as const},
  {label:'iPhone Lock Screen',families:['accessoryCircular','accessoryRectangular','accessoryInline'] as const},
  {label:'iPad',families:['extraLarge'] as const}
];
export function Preview({family,setFamily,dark,setDark,result,running,demo,name,notify}:{
  family:Family;setFamily:(v:Family)=>void;dark:boolean;setDark:(v:boolean)=>void;result:RunResult|null;
  running:boolean;demo:boolean;name:string;notify:(v:string)=>void;
}) {
  const size=sizes[family];
  const [zoom,setZoom]=useState(1);
  const [view,setView]=useState<'screen'|'widget'>('screen');
  const [positions,setPositions]=useState<Partial<Record<Family,number>>>({});
  const [area,setArea]=useState({width:380,height:290});
  const [wallpaper,setWallpaper]=useState('');
  const frame=useRef<HTMLDivElement>(null);
  const stage=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const lock=family.startsWith('accessory');
  const inline=family==='accessoryInline';
  const placements=placementsFor(family);
  const position=positions[family]??0;
  const onScreen=view==='screen'&&placements.length>0;
  const activePosition=onScreen?placements[position]:null;
  const bounds=onScreen?iphone15:size;
  const fit=Math.min(1,Math.max(0.12,(area.width-32)/bounds.width),Math.max(0.12,(area.height-48)/bounds.height));
  const scale=zoom*fit;
  const widget=result?.widget;
  useEffect(()=>{
    const view=stage.current;
    if(!view) return;
    const observer=new ResizeObserver(([entry])=>setArea({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(view);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>()=>{if(wallpaper) URL.revokeObjectURL(wallpaper);},[wallpaper]);
  async function savePNG() {
    if(!frame.current || !widget) return;
    try {
      const url=await toPng(frame.current,{pixelRatio:3,skipFonts:true,style:{transform:'none',boxShadow:'none',margin:'0'}});
      download(url,name.replace(/\.js$/i,'')+'-'+family+'.png');
      notify('Widget PNG exported');
    } catch(error) {notify('PNG export failed: '+message(error));}
  }
  return <section className="preview pane" aria-label="Widget preview">
    <div className="pane-heading">
      <div className="section-title"><h2>Preview</h2>{demo&&<span className="demo-badge">Demo data</span>}</div>
      <div className="flex-row">
        <button className="icon-btn" title="Choose wallpaper" aria-label="Choose wallpaper" onClick={()=>input.current?.click()}><ImagePlus size={17}/></button>
        {wallpaper&&<button className="icon-btn" title="Remove wallpaper" aria-label="Remove wallpaper" onClick={()=>setWallpaper('')}><X size={15}/></button>}
        <button className="button secondary png-button" title="Export PNG" aria-label="Export PNG" disabled={!widget} onClick={()=>void savePNG()}><Download size={16}/><span>PNG</span></button>
      </div>
    </div>
    <div className="preview-options">
      <span className="profile"><Smartphone size={15}/>{family==='extraLarge'?'iPad profile':'iPhone 15'}</span>
      <select aria-label="Widget size" value={family} onChange={event=>setFamily(event.target.value as Family)}>
        {groups.map(group=><optgroup key={group.label} label={group.label}>{group.families.map(item=><option key={item} value={item}>{sizes[item].label}</option>)}</optgroup>)}
      </select>
      <div className="segmented" aria-label="Preview appearance">
        <button type="button" className={!dark?'selected':''} aria-label="Light preview" aria-pressed={!dark} onClick={()=>setDark(false)}><Sun size={15}/></button>
        <button type="button" className={dark?'selected':''} aria-label="Dark preview" aria-pressed={dark} onClick={()=>setDark(true)}><Moon size={14}/></button>
      </div>
    </div>
    {placements.length>0&&<div className="preview-mode">
      <div className="segmented view-switch" aria-label="Preview view">
        <button type="button" className={onScreen?'selected':''} aria-pressed={onScreen} onClick={()=>setView('screen')}>On screen</button>
        <button type="button" className={!onScreen?'selected':''} aria-pressed={!onScreen} onClick={()=>setView('widget')}>Widget only</button>
      </div>
      {onScreen&&placements.length>1&&<select aria-label="Widget position" value={position}
        onChange={event=>setPositions(old=>({...old,[family]:Number(event.target.value)}))}>
        {placements.map((slot,index)=><option key={slot.label} value={index}>{slot.label}</option>)}
      </select>}
    </div>}
    <div className={'stage '+(dark?'stage-dark':'')} ref={stage}>
      <div className="stage-scroll">
        <div className="stage-content" style={{minWidth:Math.max(area.width,bounds.width*scale+24),minHeight:Math.max(area.height,bounds.height*scale+48)}}>
          <div className="widget-slot" style={{width:bounds.width*scale,height:bounds.height*scale}}>
            <div className={'preview-surface'+(onScreen?' device-display':'')+(dark?' dimmed':'')}
              style={{width:bounds.width,height:bounds.height,transform:'scale('+scale+')',backgroundImage:wallpaper?'url('+wallpaper+')':undefined}}
              data-device-display={onScreen?true:undefined}>
              {onScreen&&<><span className="device-camera" aria-hidden="true"/><span className="device-bottom" aria-hidden="true"/></>}
              {onScreen&&lock&&<span className="lock-time" aria-hidden="true">9:41</span>}
              <div ref={frame} data-widget-frame className={'widget-frame '+(lock?'lock-widget ':'')+(inline?'inline-widget ':'')+
                (family==='accessoryCircular'?'circular ':'')+(lock&&!inline&&widget?.addAccessoryWidgetBackground?'accessory-background ':'')+(dark?'dark-widget':'')}
                style={{left:activePosition?.x??0,top:activePosition?.y??0,width:size.width,height:size.height}}>
                {widget?<Widget node={widget} inline={inline}/>:<div className="no-widget">{!inline&&<LayoutGrid size={21}/>}<span>{running?'Running…':'No widget to preview'}</span></div>}
              </div>
            </div>
          </div>
          <div className={'stage-measure'+(size.width*scale<122?' narrow':'')} style={{width:size.width*scale}}><span>{size.width} × {size.height} pt</span></div>
        </div>
      </div>
    </div>
    <div className="preview-footer">
      <span className="preview-info" title={family==='extraLarge'?'Extra Large uses an iPad profile':lock?'Lock Screen tint and positions are approximated':'Home Screen positions use the standard iPhone 15 grid'}>
        {family==='extraLarge'?'iPad widget':!onScreen?'Widget only':lock?'Lock Screen':'Home Screen'}
      </span>
      <div className="zoom">
        <button className="icon-btn" aria-label="Zoom out" disabled={zoom<=0.5} onClick={()=>setZoom(Math.max(0.5,+(zoom-0.1).toFixed(2)))}><Minus size={14}/></button>
        <output title="Zoom relative to fit">{Math.round(zoom*100)}%</output>
        <button className="icon-btn" aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(Math.min(2,+(zoom+0.1).toFixed(2)))}><Plus size={14}/></button>
        <button className="icon-btn fit" aria-label="Fit to canvas" title="Fit to canvas" onClick={()=>setZoom(1)}><Maximize size={13}/></button>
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
