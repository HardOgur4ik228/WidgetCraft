import { useState } from 'react';
import './compatibility.css';

type Status = 'Supported' | 'Approximate' | 'Unavailable';

interface ApiEntry {
  name: string;
  status: Status;
  detail: string;
  reference: string;
}

const referenceBase = 'https://scriptable.app/docs/reference/';
const entries: ApiEntry[] = [
  {name:'Color · Font · Size · Point · Rect · LinearGradient',status:'Supported',
    detail:'Use widget colors, fonts, geometry and gradients. Font rendering depends on browser availability.',reference:'color'},
  {name:'WidgetText · WidgetImage · WidgetStack · ListWidget',status:'Approximate',
    detail:'Build nested widgets with text, images, padding, spacers, and backgrounds. Layout, text scaling and preview presentation approximate iOS.',reference:'listwidget'},
  {name:'WidgetDate · addDate()',status:'Approximate',
    detail:'Display a date, time, relative duration, signed offset or live timer in a widget or stack. Formatting follows Studio’s locale and time zone conventions.',reference:'widgetdate'},
  {name:'DrawContext · Path · SFSymbol',status:'Approximate',
    detail:'Draw text, shapes and images. Canvas sizing and text metrics differ from iOS. Symbols use Lucide equivalents or a placeholder.',reference:'drawcontext'},
  {name:'Request',status:'Supported',
    detail:'Load strings, JSON, raster images and binary data via public HTTP(S). Send text bodies. Redirects, binary bodies and multipart uploads are unavailable.',reference:'request'},
  {name:'Data · Image',status:'Approximate',
    detail:'Use UTF-8 strings, bytes, Base64 and common raster formats. PNG and JPEG data conversion preserves matching encodings. Image transcoding is unavailable.',reference:'data'},
  {name:'FileManager · Keychain',status:'Approximate',
    detail:'Use project-scoped files and keys across runs. Local and iCloud FileManager calls share the project’s virtual storage.',reference:'filemanager'},
  {name:'importModule() · module.exports',status:'Supported',
    detail:'Import another JavaScript file from the current project by name. Imports are synchronous and cached per run. Exported functions can be async.',reference:'importmodule'},
  {name:'Timer · Script.complete()',status:'Supported',
    detail:'Schedule one-shot or repeating callbacks using milliseconds. Invalidate repeating timers or call Script.complete() before the run deadline.',reference:'timer'},
  {name:'Script.setWidget() · Script.name() · config · args',status:'Supported',
    detail:'Use the selected file name, widget family, dark appearance and the configured widget parameter. The runtime simulates a widget launch.',reference:'script'},
  {name:'console · log() · logWarning() · logError()',status:'Supported',
    detail:'Inspect script messages in Console. Recognized secrets are redacted from diagnostics and network output.',reference:'console'},
  {name:'Device',status:'Approximate',
    detail:'Screen size, scale and device type reflect the selected preview profile. Locale and OS version are simulated. Battery status is unavailable.',reference:'device'},
  {name:'DateFormatter · RelativeDateTimeFormatter',status:'Approximate',
    detail:'Format dates with common patterns and relative dates with localized named or numeric styles. Parsing and calendar boundaries can differ from iOS.',reference:'relativedatetimeformatter'},
  {name:'ListWidget.refreshAfterDate',status:'Unavailable',
    detail:'The widget can store a refresh hint. iOS controls Home Screen scheduling.',reference:'listwidget'},
  {name:'Alert · WebView',status:'Unavailable',
    detail:'Interactive dialogs, embedded web pages and WebView JavaScript require a Scriptable device. Use Request for HTTP data.',reference:'webview'},
  {name:'Notification · Location',status:'Unavailable',
    detail:'Studio has no device notification, location or native geocoding service.',reference:'notification'},
  {name:'Calendar · CalendarEvent · Reminder',status:'Unavailable',
    detail:'Studio has no access to calendar events or reminders.',reference:'calendar'},
  {name:'Photos · Contacts · Shortcuts · other iOS APIs',status:'Unavailable',
    detail:'Use Scriptable on a device for platform services and native interfaces beyond the preview runtime.',reference:'script'},
];

const filters = ['All statuses','Supported','Approximate','Unavailable'] as const;

export function Compatibility() {
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState<(typeof filters)[number]>('All statuses');
  const search = query.trim().toLowerCase();
  const visible = entries.filter(entry => (status==='All statuses' || status===entry.status) &&
    (entry.name+' '+entry.detail).toLowerCase().includes(search));

  return <section className="compatibility" aria-label="Scriptable API compatibility">
    <div className="compatibility-filters">
      <label>Search APIs<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="WidgetDate, Request, Calendar…"/></label>
      <label>Status<select value={status} onChange={event=>setStatus(event.target.value as (typeof filters)[number])}>
        {filters.map(filter=><option key={filter}>{filter}</option>)}
      </select></label>
    </div>
    <div className="compatibility-list">
      {visible.map(entry=><article key={entry.name}>
        <div className="compatibility-heading">
          <h3>{entry.name}</h3>
          <span className={'compatibility-status '+entry.status.toLowerCase()}>{entry.status}</span>
        </div>
        <p>{entry.detail}</p>
        <a href={referenceBase+entry.reference+'/'} target="_blank" rel="noreferrer" aria-label={'Scriptable reference for '+entry.name}>Scriptable reference</a>
      </article>)}
      {!visible.length&&<p role="status">No APIs match these filters.</p>}
    </div>
  </section>;
}
