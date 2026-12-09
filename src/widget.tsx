import {Fragment, useEffect, useState, type CSSProperties, type ReactNode} from 'react';
import {Activity, BatteryFull, BatteryCharging, Bell, Bolt, Calendar, Circle, Clock, Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSnow, Code2, Flame, Gamepad2, Heart, Image as ImageIcon, Lock, Moon, Sparkles, Star, Sun, Terminal, Wifi} from 'lucide-react';
import {formatWidgetDate, type WidgetDateStyle} from '../shared/widget-date.mjs';

interface Color {hex: string; alpha: number}
interface Point {x:number;y:number}
interface Size {width:number;height:number}
interface Rect extends Size,Point {}
interface Font {name: string; size: number; weight: number; italic?:boolean}
interface Gradient {colors:Color[];locations:number[];startPoint:Point;endPoint:Point}
interface DrawCommand {kind:string; rect?:Rect; segments?:unknown[][];fill?:Color;stroke?:Color;width?:number;text?:string;font?:Font;alignment?:string;image?:Drawing}
interface Drawing {kind:string; name?:string; font?:Font; src?:string; commands?:DrawCommand[];size?:Size;opaque?:boolean}
export interface WidgetNode {
  addAccessoryWidgetBackground?:boolean;
  type:string; children?:WidgetNode[]; direction?:'row'|'column'; padding?:number[]; spacing?:number;
  alignment?:string; size?:Size; backgroundColor?:Color; backgroundGradient?:Gradient; backgroundImage?:Drawing;
  borderWidth?:number; borderColor?:Color; cornerRadius?:number; url?:string; text?:string; font?:Font; textColor?:Color;
  textOpacity?:number; lineLimit?:number; shadowColor?:Color; shadowRadius?:number; shadowOffset?:Point;
  image?:Drawing; imageSize?:Size; imageOpacity?:number; tintColor?:Color; fit?:'cover'|'contain';length?:number|null;
  date?:string; dateStyle?:WidgetDateStyle;
}

const symbols = {activity:Activity,bell:Bell,bolt:Bolt,calendar:Calendar,circle:Circle,cloud:Cloud,code:Code2,flame:Flame,
  gamecontroller:Gamepad2,heart:Heart,lock:Lock,moon:Moon,sparkles:Sparkles,star:Star,sun:Sun,
  clock:Clock,'sun.max':Sun,terminal:Terminal,wifi:Wifi,photo:ImageIcon,battery:BatteryFull,'battery.100':BatteryFull,
  'battery.100.bolt':BatteryCharging,'cloud.drizzle':CloudDrizzle,'cloud.rain':CloudRain,'cloud.snow':CloudSnow,'cloud.bolt':CloudLightning};
const num = (value:unknown,fallback=0,min=0,max=2000) => typeof value==='number' && Number.isFinite(value)? Math.max(min,Math.min(max,value)):fallback;
const opacity = (value:unknown) => num(value,1,0,1);
const string = (value:unknown) => typeof value==='string'?value:'';
const signed = (value:unknown) => num(value,0,-2000);
function color(value?:Color) {
  if(typeof value?.hex!=='string' || !/^[a-f0-9]{6}$/i.test(value.hex)) return undefined;
  const hex = Number.parseInt(value.hex,16);
  return 'rgba('+[hex>>16,(hex>>8)&255,hex&255,opacity(value.alpha)].join(',')+')';
}
function gradient(g?:Gradient) {
  if(!Array.isArray(g?.colors) || g.colors.length<2) return undefined;
  const points = g.colors.slice(0,32).map((c,i)=>{
    const stop = Array.isArray(g.locations) ? g.locations[i] : undefined;
    return (color(c) ?? 'transparent')+' '+num(stop,i/(g.colors.length-1),0,1)*100+'%';
  });
  const angle = Math.atan2(signed(g.endPoint?.x)-signed(g.startPoint?.x),signed(g.startPoint?.y)-signed(g.endPoint?.y))*180/Math.PI;
  return 'linear-gradient('+angle+'deg, '+points.join(',')+')';
}
function font(value?:Font):CSSProperties {
  const name = string(value?.name);
  return {fontSize:num(value?.size,14,1,180),fontWeight:num(value?.weight,400,100,900),
    fontFamily:/^[a-z0-9 _.-]+$/i.test(name)?(name==='system-ui'||name==='monospace'?name:'"'+name+'", system-ui'):undefined,
    fontStyle:value?.italic?'italic':undefined};
}
function inlineSource(image?:Drawing) {
  const src = string(image?.src);
  return /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(src)?src:undefined;
}
const cssAlign = (align:unknown) => align==='start'?'flex-start':align==='end'?'flex-end':align==='center'?'center':align==='stretch'?'stretch':undefined;
const textAlign = (align:unknown) => align==='center'?'center':align==='end'?'right':'left';
function safeLink(value:unknown) {
  try { const url=new URL(string(value)); return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:undefined; }
  catch { return undefined; }
}
function imageBody(image:Drawing|undefined,style:CSSProperties={},tint?:string,depth=0):ReactNode {
  if(!image || depth>5) return null;
  if(image.kind==='symbol') {
    const name=string(image.name);
    const key=name.replace(/\.fill$/,'') as keyof typeof symbols;
    const Icon=Object.hasOwn(symbols,key)?symbols[key]:Circle;
    return <Icon aria-label={name} style={{width:style.width ?? num(image.font?.size,22),height:style.height ?? num(image.font?.size,22),color:tint, ...style}}
      strokeWidth={name.endsWith('.fill')?2.2:1.75} />;
  }
  if(image.kind==='drawing') {
    const width=num(image.size?.width,100,1),height=num(image.size?.height,100,1);
    return <svg aria-label="DrawContext image" viewBox={'0 0 '+width+' '+height} style={{width,height,...style}}>
      {image.opaque && <rect width={width} height={height} fill="white"/>}
      {Array.isArray(image.commands)&&image.commands.slice(0,650).map((command,i)=><Draw key={i} command={command} depth={depth+1}/>)}
    </svg>;
  }
  const src=inlineSource(image);
  if(!src) return null;
  if(tint) return <span aria-label="Tinted widget image" style={{display:'block',width:24,height:24,...style,backgroundColor:tint,
    mask:'url('+src+') center / '+(style.objectFit??'contain')+' no-repeat'}}/>;
  return <img alt="" src={src} style={{maxWidth:'100%',maxHeight:'100%',...style}}/>;
}
function Draw({command,depth}:{command:DrawCommand;depth:number}) {
  if(!command) return null;
  const r=command.rect;
  const x=signed(r?.x),y=signed(r?.y),w=num(r?.width),h=num(r?.height);
  const props={fill:color(command.fill)??'none',stroke:color(command.stroke),strokeWidth:num(command.width,1)};
  if(command.kind==='rect') return <rect x={x} y={y} width={w} height={h} {...props}/>;
  if(command.kind==='ellipse') return <ellipse cx={x+w/2} cy={y+h/2} rx={w/2} ry={h/2} {...props}/>;
  if(command.kind==='path' && Array.isArray(command.segments)) {
    const d=command.segments.slice(0,3000).filter(segment=>Array.isArray(segment)&&['M','L','C','Q','A','Z'].includes(String(segment[0])))
      .map(segment=>[segment[0],...segment.slice(1,8).map(signed)].join(' ')).join(' ');
    return <path d={d} {...props}/>;
  }
  if(command.kind==='text') {
    const align=command.alignment;
    return <text x={x+(align==='center'?w/2:align==='end'?w:0)} y={y} dominantBaseline="text-before-edge"
      textAnchor={align==='center'?'middle':align==='end'?'end':'start'} style={font(command.font)} {...props}>{string(command.text)}</text>;
  }
  if(command.kind==='image') return <foreignObject x={x} y={y} width={w} height={h}>{imageBody(command.image,{width:w,height:h},undefined,depth)}</foreignObject>;
  return null;
}

function displayText(node:WidgetNode,now:number) {
  return node.date&&node.dateStyle?formatWidgetDate(node.date,node.dateStyle,now)||string(node.text):string(node.text);
}

function renderNode(node:WidgetNode,depth:number,budget:{left:number},now:number,parentDirection?:string):ReactNode {
  if(!node || depth>24 || --budget.left<0) return null;
  const link=safeLink(node.url);
  const select=link?()=>window.open(link,'_blank','noopener,noreferrer'):undefined;
  const clickable=link?{onClick:(event:React.MouseEvent)=>{event.stopPropagation();select?.();},onKeyDown:(event:React.KeyboardEvent)=>{
    if(event.target===event.currentTarget && (event.key==='Enter'||event.key===' ')) {event.preventDefault();event.stopPropagation();select?.();}
  },role:'link',tabIndex:0,title:link}:undefined;
  if(node.type==='spacer') return <span style={typeof node.length==='number'?{flex:'0 0 '+num(node.length)+'px'}:{flex:'1 1 0'}}/>;
  if(node.type==='text') {
    const shadow=color(node.shadowColor);
    const lines=num(node.lineLimit,0,0,40);
    return <span className="widget-text" {...clickable} style={{
      ...font(node.font),color:color(node.textColor),opacity:opacity(node.textOpacity),textAlign:textAlign(node.alignment),
      textShadow:shadow?signed(node.shadowOffset?.x)+'px '+signed(node.shadowOffset?.y)+'px '+num(node.shadowRadius)+'px '+shadow:undefined,
      whiteSpace:lines===1?'nowrap':undefined,textOverflow:lines===1?'ellipsis':undefined,
      display:lines>1?'-webkit-box':undefined,WebkitLineClamp:lines>1?lines:undefined,WebkitBoxOrient:lines>1?'vertical':undefined
    }}>{displayText(node,now).slice(0,12000)}</span>;
  }
  const borderColor=color(node.borderColor);
  const border=borderColor && node.borderWidth ? num(node.borderWidth,0,0,30)+'px solid '+borderColor : undefined;
  if(node.type==='image') {
    const imageStyle:CSSProperties={width:num(node.imageSize?.width)||undefined,
      height:num(node.imageSize?.height)||undefined,objectFit:node.fit==='cover'?'cover':'contain',
      opacity:opacity(node.imageOpacity),border,borderRadius:num(node.cornerRadius)};
    return <span className="widget-image" {...clickable} style={{alignSelf:parentDirection==='row'?undefined:cssAlign(node.alignment)}}>{imageBody(node.image,imageStyle,color(node.tintColor))}</span>;
  }
  if(node.type!=='widget'&&node.type!=='stack') return null;
  const bgGradient=gradient(node.backgroundGradient);
  const bgUrl=inlineSource(node.backgroundImage);
  return <div className={'widget-node '+(node.type==='widget'?'widget-root':'widget-stack')} {...clickable} style={{
    flexDirection:node.direction==='row'?'row':'column',alignItems:cssAlign(node.alignment),gap:num(node.spacing,0,0,150),
    width:num(node.size?.width)||undefined,height:num(node.size?.height)||undefined,
    padding:Array.isArray(node.padding)?node.padding.slice(0,4).map(n=>num(n,0,0,300)+'px').join(' '):undefined,
    backgroundColor:color(node.backgroundColor),backgroundImage:bgGradient||(bgUrl?'url('+bgUrl+')':undefined),
    border,borderRadius:num(node.cornerRadius)||undefined
  }}>
    {node.backgroundImage && !bgGradient && !bgUrl && <div className="widget-bg">{imageBody(node.backgroundImage,{width:'100%',height:'100%'})}</div>}
    {Array.isArray(node.children)&&node.children.slice(0,250).map((child,index)=><Fragment key={index}>
      {renderNode(child,depth+1,budget,now,node.direction)}
    </Fragment>)}
  </div>;
}
function inlineWidget(root:WidgetNode):WidgetNode {
  let text:WidgetNode|undefined;
  let icon:WidgetNode|undefined;
  let remaining=850;
  function collect(node:WidgetNode,depth:number) {
    if(!node||depth>24||--remaining<0||(text&&icon)) return;
    if(node.type==='text'&&!text) {
      text={...node,font:{name:'system-ui',size:14,weight:600},lineLimit:1,shadowColor:undefined,alignment:'start'};
    } else if(node.type==='image'&&!icon) {
      icon={...node,imageSize:{width:14,height:14},alignment:'center',borderWidth:0};
    } else if(Array.isArray(node.children)) {
      for(const child of node.children.slice(0,250)) collect(child,depth+1);
    }
  }
  collect(root,0);
  return {type:'widget',direction:'row',alignment:'center',padding:[0,0,0,0],spacing:4,url:root.url,
    children:[...(icon?[icon]:[]),...(text?[text]:[])]};
}
export function Widget({node,inline=false}:{node:WidgetNode;inline?:boolean}) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    let remaining=850;
    function includesDate(current:WidgetNode,depth=0):boolean {
      if(!current||depth>24||--remaining<0) return false;
      return Boolean(current.date&&current.dateStyle) || Boolean(Array.isArray(current.children)&&
        current.children.slice(0,250).some(child=>includesDate(child,depth+1)));
    }
    if(!includesDate(node)) return;
    setNow(Date.now());
    const interval=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(interval);
  },[node]);
  return renderNode(inline?inlineWidget(node):node,0,{left:850},now);
}
