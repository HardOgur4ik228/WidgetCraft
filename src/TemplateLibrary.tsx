import {Activity, BatteryFull, BookOpen, Calendar, Clock, CloudSun, FileCode2, Gamepad2, GitBranch, Hourglass, Search, Sparkles, Star, Terminal} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Template} from './api';
import './template-library.css';

interface CatalogTemplate extends Template {
  category?:string;
  preview?:{color:string;headline:string;detail:string};
}

const icons = {hello:Sparkles,weather:CloudSun,calendar:Calendar,clock:Clock,github:GitBranch,pc:Activity,
  countdown:Hourglass,battery:BatteryFull,cs2:Gamepad2,steam:Gamepad2,codex:Terminal,school:BookOpen};
const favoriteKey='widgetcraft.template-favorites';

function readFavorites():string[] {
  try {
    const data:unknown=JSON.parse(localStorage.getItem(favoriteKey)??'[]');
    return Array.isArray(data)?data.filter(item=>typeof item==='string'):[];
  } catch {return [];}
}

export function TemplateLibrary({templates,busy,onCreate}:{templates:CatalogTemplate[];busy:boolean;onCreate:(templateId:string)=>void}) {
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [favoriteOnly,setFavoriteOnly]=useState(false);
  const [favorites,setFavorites]=useState(readFavorites);
  const categories=[...new Set(templates.map(item=>item.category??'Other'))];
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible=templates.filter(item=>{
    const text=`${item.name} ${item.description} ${item.category??''}`.toLowerCase();
    return (!category||(item.category??'Other')===category)&&(!favoriteOnly||favorites.includes(item.id))&&terms.every(term=>text.includes(term));
  });
  useEffect(()=>{
    try {localStorage.setItem(favoriteKey,JSON.stringify(favorites));} catch { /* Favorites remain available for this dialog. */ }
  },[favorites]);

  return <div className="catalog-library">
    <div className="catalog-controls">
      <label className="catalog-search"><Search size={16} aria-hidden="true"/><input autoFocus type="search" value={query} aria-label="Search templates"
        onChange={event=>setQuery(event.target.value)} placeholder="Search templates"/></label>
      <select aria-label="Template category" value={category} onChange={event=>setCategory(event.target.value)}>
        <option value="">All categories</option>
        {categories.map(name=><option key={name}>{name}</option>)}
      </select>
      <button type="button" className="button secondary catalog-favorite-filter" aria-pressed={favoriteOnly} onClick={()=>setFavoriteOnly(value=>!value)}><Star size={15}/>Favorites</button>
    </div>
    {visible.length?<div className="catalog-grid">{visible.map(template=>{
      const Icon=Object.hasOwn(icons,template.id)?icons[template.id as keyof typeof icons]:FileCode2;
      const favorite=favorites.includes(template.id);
      return <article className="catalog-card" key={template.id}>
        <div className="catalog-thumbnail" style={{backgroundColor:template.preview?.color??'#35465e'}} aria-hidden="true">
          <div className="catalog-thumbnail-icon"><Icon size={20} strokeWidth={1.7}/></div>
          <div><strong>{template.preview?.headline??template.name}</strong>{template.preview&&<small>{template.preview.detail}</small>}</div>
        </div>
        <div className="catalog-description">
          <h3>{template.name}</h3>
          <p>{template.description}</p>
        </div>
        <div className="catalog-card-actions">
          <button type="button" className="button secondary" aria-label={`Use ${template.name} template`} disabled={busy} onClick={()=>onCreate(template.id)}>Use template</button>
          <button type="button" className="icon-btn catalog-star" title={favorite?'Remove from favorites':'Add to favorites'}
            aria-label={favorite?`Remove ${template.name} from favorites`:`Add ${template.name} to favorites`} aria-pressed={favorite}
            onClick={()=>setFavorites(old=>favorite?old.filter(item=>item!==template.id):[...old,template.id])}><Star size={17}/></button>
        </div>
      </article>;
    })}</div>:<p className="catalog-empty" role="status">{favoriteOnly&&!favorites.length?'Star a template to find it here.':'No templates match your filters.'}</p>}
  </div>;
}
