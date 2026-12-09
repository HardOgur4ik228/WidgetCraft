(() => {
  'use strict';
  const env = JSON.parse(__environment);
  const requestBridge = __request;
  const utilityBridge = __utility;
  const compileModule = __compileModule;
  const scheduleTimer = __scheduleTimer;
  const cancelTimer = __cancelTimer;
  const completeRun = __complete;
  const logs = [];
  const warnings = new Set();
  const files = Object.assign(Object.create(null), env.state.files);
  const keys = Object.assign(Object.create(null), env.state.keys);
  const keyValues = new Set(Object.values(keys));
  const imported = new Map();
  const timerCallbacks = new Map();
  let nextTimer = 0;
  let widget = null;
  const warn = (message) => { if (warnings.size < 100) warnings.add(message); };
  const supported = (object, name) => new Proxy(object, {
    get(target, key, receiver) {
      if (typeof key === 'string' && !['then', 'toJSON'].includes(key) && !(key in target)) {
        warn(name + '.' + key + ' is unsupported');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  function utility(...args) {
    const result = JSON.parse(utilityBridge(JSON.stringify(args)));
    if (result.error) throw new Error(result.error);
    return result.value;
  }
  function importModule(name) {
    if (typeof name !== 'string' || !/^(?:\.\/)?[^\x00-\x1f<>:"/\\|?*]{1,103}$/.test(name) ||
      ['.','..'].includes(name.replace(/^\.\//,''))) {
      throw new Error('importModule requires a sibling JavaScript file in the current project');
    }
    const filename = name.replace(/^\.\//,'').replace(/\.js$/i,'')+'.js';
    const key = filename.toLowerCase();
    if (imported.has(key)) return imported.get(key).exports;
    const module = Object.defineProperty({exports:{}},'filename',{value:filename,enumerable:true});
    imported.set(key,module);
    try {
      const execute = compileModule(key);
      execute(module,module.exports);
      return module.exports;
    } catch (error) {
      imported.delete(key);
      throw error;
    }
  }
  const cleanPath = (value) => {
    const input = String(value).replace(/\\/g, '/');
    if (input.split('/').includes('..')) throw new Error('Parent paths are unavailable in virtual storage');
    return '/' + input.split('/').filter(p => p && p !== '.').join('/');
  };
  function write(object, key, value) {
    value = String(value);
    if (value.length > 200000 || Object.keys(object).length >= 256 && !Object.hasOwn(object, key)) {
      throw new Error('Virtual storage limit reached');
    }
    const previous = object[key];
    object[key] = value;
    if (JSON.stringify(object).length > 1000000) {
      if (previous === undefined) delete object[key]; else object[key] = previous;
      throw new Error('Virtual storage limit reached');
    }
  }
  class Color {
    constructor(hex, alpha = 1) {
      hex = String(hex).replace(/^#/, '');
      if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) throw new Error('Invalid Color hex: ' + hex);
      this.hex = hex.length === 3 ? hex.replace(/./g, c => c + c).toLowerCase() : hex.toLowerCase();
      this.alpha = Math.min(1, Math.max(0, Number(alpha)));
      [this.red, this.green, this.blue] = this.hex.match(/../g).map(c => parseInt(c, 16) / 255);
    }
    static dynamic(light, dark) { return env.dark ? dark : light; }
    static clear() { return new Color('000', 0); }
  }
  for (const [name, hex] of Object.entries({
    black:'000000', white:'ffffff', red:'ff3b30', green:'34c759', blue:'007aff',
    gray:'8e8e93', lightGray:'aeaeb2', darkGray:'48484a', yellow:'ffcc00', orange:'ff9500',
    purple:'af52de', pink:'ff2d55', brown:'a2845e', cyan:'32ade6', magenta:'ff00ff'
  })) Color[name] = () => new Color(hex);

  class Font {
    constructor(name, size) { Object.assign(this, {name:String(name),size:Number(size),weight:400}); }
  }
  for (const [weight, name] of [[100,'ultraLight'],[200,'thin'],[300,'light'],[400,'regular'],
    [500,'medium'],[600,'semibold'],[700,'bold'],[800,'heavy'],[900,'black']]) {
    Font[name + 'SystemFont'] = (size) => Object.assign(new Font('system-ui',size), {weight});
    Font[name + 'MonospacedSystemFont'] = (size) => Object.assign(new Font('monospace',size), {weight});
  }
  Font.systemFont = Font.regularSystemFont;
  Font.italicSystemFont = (size) => Object.assign(new Font('system-ui',size), {italic:true});
  for (const [name, size, weight] of [['largeTitle',34,400],['title1',28,400],['title2',22,400],['title3',20,400],
    ['headline',17,600],['body',17,400],['callout',16,400],['subheadline',15,400],['footnote',13,400],
    ['caption1',12,400],['caption2',11,400]]) Font[name] = () => Object.assign(new Font('system-ui',size), {weight});

  class Size { constructor(width, height) { Object.assign(this, {width:+width,height:+height}); } }
  class Data {
    #base64;
    constructor(base64) { this.#base64 = base64; }
    static fromString(text) { return new Data(utility('encodeText',String(text))); }
    static fromBytes(bytes) { return new Data(utility('encodeBytes',bytes)); }
    static fromBase64String(base64) {
      return typeof base64==='string' && utility('validateBase64',base64) ? new Data(base64) : null;
    }
    static fromFile(path) {
      const manager = FileManager.local();
      return manager.fileExists(path) && !manager.isDirectory(path) ? manager.read(path) : null;
    }
    static fromJPEG(image) { return dataFromImage(image,'jpeg'); }
    static fromPNG(image) { return dataFromImage(image,'png'); }
    getBytes() { return utility('decodeBytes',this.#base64); }
    toBase64String() { return this.#base64; }
    toRawString(encoding) { return utility('decodeText',this.#base64,encoding); }
  }
  function dataFromImage(image,format) {
    const prefix = 'data:image/'+format+';base64,';
    if (image?.kind==='data' && typeof image.src==='string' && image.src.startsWith(prefix)) {
      return Data.fromBase64String(image.src.slice(prefix.length));
    }
    warn('Data.from'+format.toUpperCase()+' requires an existing '+format.toUpperCase()+' image in Studio');
    return null;
  }
  class Image {
    constructor(value) { Object.assign(this,value); }
    static fromData(data) {
      if (!(data instanceof Data)) return null;
      const base64 = data.toBase64String();
      const info = utility('rasterInfo',base64);
      return info ? new Image({kind:'data',src:'data:'+info.mime+';base64,'+base64,size:new Size(info.width,info.height)}) : null;
    }
    static fromFile(path) {
      const manager = FileManager.local();
      return manager.fileExists(path) && !manager.isDirectory(path) ? manager.readImage(path) : null;
    }
  }
  class Point { constructor(x, y) { Object.assign(this, {x:+x,y:+y}); } }
  class Rect {
    constructor(x, y, width, height) { Object.assign(this,{x:+x,y:+y,width:+width,height:+height}); }
    get origin() { return new Point(this.x,this.y); }
    get size() { return new Size(this.width,this.height); }
    get minX() { return this.x; }
    get minY() { return this.y; }
    get maxX() { return this.x + this.width; }
    get maxY() { return this.y + this.height; }
  }
  class LinearGradient {
    colors = [];
    locations = [];
    startPoint = new Point(0.5, 0);
    endPoint = new Point(0.5, 1);
  }
  class Path {
    segments = [];
    move(p) { this.segments.push(['M',p.x,p.y]); }
    addLine(p) { this.segments.push(['L',p.x,p.y]); }
    addQuadCurve(p, c) { this.segments.push(['Q',c.x,c.y,p.x,p.y]); }
    addCurve(p, a, b) { this.segments.push(['C',a.x,a.y,b.x,b.y,p.x,p.y]); }
    addLines(points) { if (points.length) { this.move(points[0]); for(const point of points.slice(1)) this.addLine(point); } }
    closeSubpath() { this.segments.push(['Z']); }
    addRect(r) {
      this.move(new Point(r.x,r.y)); this.addLine(new Point(r.maxX,r.y));
      this.addLine(new Point(r.maxX,r.maxY)); this.addLine(new Point(r.x,r.maxY)); this.closeSubpath();
    }
    addRects(rects) { for (const r of rects) this.addRect(r); }
    addRoundedRect(r, radius, radiusY = radius) {
      const x = Math.max(0,Math.min(radius,r.width/2)), y = Math.max(0,Math.min(radiusY,r.height/2));
      this.move(new Point(r.x+x,r.y));
      this.segments.push(['L',r.maxX-x,r.y],['Q',r.maxX,r.y,r.maxX,r.y+y],
        ['L',r.maxX,r.maxY-y],['Q',r.maxX,r.maxY,r.maxX-x,r.maxY],
        ['L',r.x+x,r.maxY],['Q',r.x,r.maxY,r.x,r.maxY-y],['L',r.x,r.y+y],
        ['Q',r.x,r.y,r.x+x,r.y],['Z']);
    }
    addEllipse(r) {
      const rx=r.width/2, ry=r.height/2, x=r.x+rx, y=r.y+ry;
      this.segments.push(['M',x-rx,y],['A',rx,ry,0,1,0,x+rx,y],['A',rx,ry,0,1,0,x-rx,y],['Z']);
    }
  }
  class DrawContext {
    size = new Size(100,100);
    opaque = false;
    respectScreenScale = false;
    commands = [];
    path = [];
    fill = Color.black();
    stroke = Color.black();
    lineWidth = 1;
    font = Font.systemFont(12);
    textColor = Color.black();
    alignment = 'start';
    constructor() { return supported(this,'DrawContext'); }
    addPath(path) { this.path.push(...path.segments); }
    setFillColor(color) { this.fill = color; }
    setStrokeColor(color) { this.stroke = color; }
    setLineWidth(width) { this.lineWidth = width; }
    fillPath() { this.commands.push({kind:'path',segments:this.path,fill:this.fill}); this.path = []; }
    strokePath() { this.commands.push({kind:'path',segments:this.path,stroke:this.stroke,width:this.lineWidth}); this.path = []; }
    fillRect(rect) { this.commands.push({kind:'rect',rect,fill:this.fill}); }
    strokeRect(rect) { this.commands.push({kind:'rect',rect,stroke:this.stroke,width:this.lineWidth}); }
    fillEllipse(rect) { this.commands.push({kind:'ellipse',rect,fill:this.fill}); }
    strokeEllipse(rect) { this.commands.push({kind:'ellipse',rect,stroke:this.stroke,width:this.lineWidth}); }
    setFont(font) { this.font = font; }
    setTextColor(color) { this.textColor = color; }
    setTextAlignedLeft() { this.alignment = 'start'; }
    setTextAlignedCenter() { this.alignment = 'center'; }
    setTextAlignedRight() { this.alignment = 'end'; }
    drawText(text, point) { this.drawTextInRect(text,new Rect(point.x,point.y,0,0)); }
    drawTextInRect(text, rect) {
      this.commands.push({kind:'text',text:String(text),rect,font:this.font,fill:this.textColor,alignment:this.alignment});
    }
    drawImageAtPoint(image, point) {
      this.drawImageInRect(image,new Rect(point.x,point.y,image?.size?.width ?? 24,image?.size?.height ?? 24));
    }
    drawImageInRect(image, rect) { this.commands.push({kind:'image',image,rect}); }
    getImage() {
      warn('DrawContext uses approximate browser drawing and text metrics');
      return new Image({kind:'drawing',size:this.size,commands:[...this.commands],opaque:this.opaque});
    }
  }
  class SFSymbol {
    constructor(name) { this.image = new Image({kind:'symbol',name:String(name),size:new Size(22,22)}); }
    static named(name) {
      warn('SFSymbol uses Lucide equivalents; unknown symbols use a placeholder');
      return supported(new SFSymbol(name),'SFSymbol');
    }
    applyFont(font) {
      this.image.font = font;
      this.image.size = new Size(font.size,font.size);
    }
  }
  class WidgetText {
    constructor(text, api = 'WidgetText') {
      Object.assign(this,{type:'text',text:String(text),font:Font.systemFont(14),textColor:null,textOpacity:1,
        lineLimit:0,shadowColor:null,shadowRadius:0,shadowOffset:null,url:null,alignment:'start'});
      return supported(this,api);
    }
    leftAlignText() { this.alignment = 'start'; }
    centerAlignText() { this.alignment = 'center'; }
    rightAlignText() { this.alignment = 'end'; }
    get minimumScaleFactor() { return this.scaleFactor ?? 1; }
    set minimumScaleFactor(value) {
      this.scaleFactor = value;
      if (value !== 1) warn('WidgetText.minimumScaleFactor is approximated by browser wrapping and line limits');
    }
  }
  class WidgetDate extends WidgetText {
    constructor(date) {
      super('','WidgetDate');
      this.date = date;
      this.dateStyle = 'date';
    }
    applyDateStyle() { this.dateStyle = 'date'; }
    applyTimeStyle() { this.dateStyle = 'time'; }
    applyRelativeStyle() { this.dateStyle = 'relative'; }
    applyOffsetStyle() { this.dateStyle = 'offset'; }
    applyTimerStyle() { this.dateStyle = 'timer'; }
    toJSON() {
      return {...this,text:utility('widgetDate',this.date,this.dateStyle)};
    }
  }
  class WidgetImage {
    constructor(image) {
      Object.assign(this,{type:'image',image,resizable:true,imageSize:null,imageOpacity:1,cornerRadius:0,
        borderWidth:0,borderColor:null,containerRelativeShape:false,tintColor:null,url:null,alignment:'start',fit:'contain'});
      return supported(this,'WidgetImage');
    }
    leftAlignImage() { this.alignment = 'start'; }
    centerAlignImage() { this.alignment = 'center'; }
    rightAlignImage() { this.alignment = 'end'; }
    applyFittingContentMode() { this.fit = 'contain'; }
    applyFillingContentMode() { this.fit = 'cover'; }
  }
  class WidgetContainer {
    constructor(type, direction, padding) {
      Object.assign(this,{type,direction,padding,children:[],spacing:0,alignment:'center',size:null,backgroundColor:null,
        backgroundGradient:null,backgroundImage:null,borderWidth:0,borderColor:null,cornerRadius:0,url:null});
    }
    addText(text) { const item = new WidgetText(text); this.children.push(item); return item; }
    addDate(date) {
      if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error('addDate requires a valid Date');
      const item = new WidgetDate(date);
      this.children.push(item);
      return item;
    }
    addImage(image) { const item = new WidgetImage(image); this.children.push(item); return item; }
    addStack() { const item = new WidgetStack(); this.children.push(item); return item; }
    addSpacer(length) { this.children.push({type:'spacer',length:length == null ? null : Number(length)}); }
    setPadding(top, left, bottom, right) { this.padding = [top,right,bottom,left].map(Number); }
  }
  class WidgetStack extends WidgetContainer {
    constructor() { super('stack','row',[0,0,0,0]); return supported(this,'WidgetStack'); }
    layoutHorizontally() { this.direction = 'row'; }
    layoutVertically() { this.direction = 'column'; }
    topAlignContent() { this.alignment = 'start'; }
    centerAlignContent() { this.alignment = 'center'; }
    bottomAlignContent() { this.alignment = 'end'; }
  }
  class ListWidget extends WidgetContainer {
    constructor() {
      super('widget','column',[]);
      this.useDefaultPadding();
      this.alignment = 'stretch';
      this.addAccessoryWidgetBackground = false;
      return supported(this,'ListWidget');
    }
    useDefaultPadding() {
      const gap = env.family==='accessoryInline'?0:env.family==='accessoryRectangular'?4:env.family==='accessoryCircular'?8:16;
      this.padding = [gap,gap,gap,gap];
    }
    get refreshAfterDate() { return this.refreshDate ?? null; }
    set refreshAfterDate(value) {
      this.refreshDate = value;
      if(value != null) warn('ListWidget.refreshAfterDate does not schedule Studio runs');
    }
  }
  for (const family of ['Small','Medium','Large','ExtraLarge','AccessoryCircular','AccessoryRectangular','AccessoryInline']) {
    ListWidget.prototype['present' + family] = async function () {
      widget = this;
      warn('present' + family + ' displays in the selected Studio preview family');
    };
  }
  class Request {
    constructor(url) {
      Object.assign(this,{url:String(url),method:'GET',headers:{},body:null,timeoutInterval:10,response:null,
        allowInsecureRequest:false});
      return supported(this,'Request');
    }
    async loadResponse(binary) {
      if (this.allowInsecureRequest) warn('Request.allowInsecureRequest is ignored; TLS verification stays enabled');
      if (this.body instanceof Data) throw unavailable('Request.body with Data','Use a text body in Studio.');
      const raw = await requestBridge(JSON.stringify({
        url:this.url,method:this.method,headers:this.headers,body:this.body,timeoutInterval:this.timeoutInterval,binary
      }));
      const result = JSON.parse(raw);
      if (result.error) throw new Error(result.error);
      this.response = {statusCode:result.statusCode,headers:result.headers,url:result.url};
      return result;
    }
    async loadString() { return (await this.loadResponse(false)).text; }
    async loadJSON() { return JSON.parse(await this.loadString()); }
    async loadImage() {
      const result = await this.loadResponse(true);
      const image = Image.fromData(Data.fromBase64String(result.base64));
      if (!image) throw new Error('Expected a readable PNG, JPEG, GIF, WebP or AVIF response');
      return image;
    }
    async load() {
      const result = await this.loadResponse(true);
      return typeof result.base64==='string' ? new Data(result.base64) : Data.fromString(result.text ?? '');
    }
  }
  const rawPrefix = '\u0000widgetcraft-data\u0000';
  const textPrefix = '\u0000widgetcraft-text\u0000';
  function readStored(path) {
    const p = cleanPath(path);
    if (!Object.hasOwn(files,p)) throw new Error('Virtual file not found: ' + p);
    return files[p];
  }
  class FileManager {
    static local() { return supported(new FileManager(),'FileManager'); }
    static iCloud() { warn('FileManager.iCloud uses virtual local project storage'); return FileManager.local(); }
    documentsDirectory() { return '/documents'; }
    libraryDirectory() { return '/library'; }
    cacheDirectory() { return '/cache'; }
    temporaryDirectory() { return '/temp'; }
    joinPath(a,b) { return cleanPath(a + '/' + b); }
    fileName(path, includeExtension = false) {
      const name = cleanPath(path).split('/').pop();
      return includeExtension ? name : name.replace(/\.[^.]+$/, '');
    }
    fileExtension(path) { return cleanPath(path).split('/').pop().match(/\.([^.]+)$/)?.[1] ?? ''; }
    fileExists(path) {
      const p = cleanPath(path);
      return Object.hasOwn(files,p) || Object.hasOwn(files,p+'/') || ['/documents','/library','/cache','/temp'].includes(p)
        || Object.keys(files).some(key => key.startsWith(p+'/'));
    }
    isDirectory(path) { const p=cleanPath(path); return !Object.hasOwn(files,p) && this.fileExists(p); }
    readString(path) {
      const value = readStored(path);
      if (value.startsWith(textPrefix)) return value.slice(textPrefix.length);
      if (value.startsWith(rawPrefix)) return this.read(path)?.toRawString() ?? null;
      return value;
    }
    writeString(path,value) {
      const text = String(value);
      write(files,cleanPath(path),text.startsWith(rawPrefix) || text.startsWith(textPrefix) ? textPrefix+text : text);
    }
    read(path) {
      const value = readStored(path);
      if (value.startsWith(rawPrefix)) return Data.fromBase64String(value.slice(rawPrefix.length));
      return Data.fromString(value.startsWith(textPrefix) ? value.slice(textPrefix.length) : value);
    }
    write(path,data) {
      if (!(data instanceof Data)) throw new Error('FileManager.write requires Data');
      write(files,cleanPath(path),rawPrefix+data.toBase64String());
    }
    writeImage(path,image) {
      if (image?.kind==='data' && typeof image.src==='string') {
        const base64 = image.src.match(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,(.+)$/)?.[1];
        const data = Data.fromBase64String(base64);
        if (data) { this.write(path,data); return; }
      }
      this.writeString(path,JSON.stringify(image));
    }
    readImage(path) {
      const stored = readStored(path);
      if (stored.startsWith(rawPrefix)) return Image.fromData(this.read(path));
      try {
        const image = JSON.parse(this.readString(path));
        if (image?.kind==='data') return Image.fromData(Data.fromBase64String(image.src?.split(',')[1]));
        return ['drawing','symbol'].includes(image?.kind) ? new Image(image) : null;
      } catch { return null; }
    }
    createDirectory(path) { write(files,cleanPath(path) + '/',''); }
    listContents(path) {
      const p = cleanPath(path) + '/';
      return [...new Set(Object.keys(files).filter(key => key.startsWith(p) && key !== p).map(key => key.slice(p.length).split('/')[0]))];
    }
    remove(path) {
      const p = cleanPath(path);
      for(const key of Object.keys(files)) if(key===p || key.startsWith(p+'/')) delete files[key];
    }
    copy(from,to) { write(files,cleanPath(to),readStored(from)); }
    move(from,to) { this.copy(from,to); this.remove(from); }
  }
  const Keychain = supported({
    contains:key => Object.hasOwn(keys,key),
    get:key => { if (!Object.hasOwn(keys,key)) throw new Error('Keychain entry missing: '+key); return keys[key]; },
    set:(key,value) => {
      write(keys,String(key),value);
      if(keyValues.size<512) keyValues.add(String(value));
    },
    remove:key => { delete keys[key]; }
  },'Keychain');
  const Device = supported({
    isUsingDarkAppearance:() => env.dark, model:() => env.device.kind==='phone'?'iPhone':'iPad', name:() => env.device.label,
    systemName:() => env.device.kind==='phone'?'iOS':'iPadOS', systemVersion:() => '17.0', screenScale:() => env.device.scale,
    screenSize:() => new Size(env.device.width,env.device.height),
    screenResolution:() => new Size(env.device.width*env.device.scale,env.device.height*env.device.scale),
    isPhone:() => env.device.kind==='phone', isPad:() => env.device.kind==='tablet', locale:() => 'en_US', language:() => 'en',
    batteryLevel:() => { warn('Device battery status is unavailable in Studio'); return -1; },
    isCharging:() => { warn('Device battery status is unavailable in Studio'); return false; }
  },'Device');
  class DateFormatter {
    dateFormat = 'yyyy-MM-dd HH:mm';
    locale = 'en_US';
    constructor() { return supported(this,'DateFormatter'); }
    string(date) {
      if (this.locale !== 'en_US') warn('DateFormatter locale-specific names are approximated in English');
      const month = ['January','February','March','April','May','June','July','August','September','October','November','December'][date.getMonth()];
      const day = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][date.getDay()];
      const pad = (value,length=2) => String(value).padStart(length,'0');
      const h = date.getHours();
      const parts = {yyyy:date.getFullYear(),yy:pad(date.getFullYear()%100),MMMM:month,MMM:month?.slice(0,3),
        MM:pad(date.getMonth()+1),M:date.getMonth()+1,EEEE:day,EEE:day?.slice(0,3),dd:pad(date.getDate()),
        d:date.getDate(),HH:pad(h),H:h,hh:pad(h%12||12),h:h%12||12,mm:pad(date.getMinutes()),
        m:date.getMinutes(),ss:pad(date.getSeconds()),s:date.getSeconds(),SSS:pad(date.getMilliseconds(),3),a:h<12?'AM':'PM'};
      return this.dateFormat.replace(/'([^']*)'|yyyy|yy|MMMM|MMM|MM|EEEE|EEE|dd|HH|hh|mm|ss|SSS|[MdHhmsa]/g,
        (token,literal) => literal ?? parts[token]);
    }
    date(value) {
      warn('DateFormatter.date uses JavaScript date parsing');
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    useShortDateStyle() { this.dateFormat = 'M/d/yy'; }
    useMediumDateStyle() { this.dateFormat = 'MMM d, yyyy'; }
    useLongDateStyle() { this.dateFormat = 'MMMM d, yyyy'; }
    useFullDateStyle() { this.dateFormat = 'EEEE, MMMM d, yyyy'; }
    useShortTimeStyle() { this.dateFormat = 'h:mm a'; }
    useMediumTimeStyle() { this.dateFormat = 'h:mm:ss a'; }
    useNoDateStyle() { this.dateFormat = 'HH:mm'; }
    useNoTimeStyle() { this.dateFormat = 'yyyy-MM-dd'; }
  }
  class RelativeDateTimeFormatter {
    locale = 'en-US';
    #numeric = 'auto';
    useNamedDateTimeStyle() { this.#numeric = 'auto'; }
    useNumericDateTimeStyle() { this.#numeric = 'always'; }
    string(date, referenceDate) {
      if (!(date instanceof Date) || !(referenceDate instanceof Date) ||
        !Number.isFinite(date.getTime()) || !Number.isFinite(referenceDate.getTime())) {
        throw new Error('RelativeDateTimeFormatter.string requires two valid dates');
      }
      return utility('relativeDate',date.getTime(),referenceDate.getTime(),this.locale?.replaceAll('_','-') || 'en-US',this.#numeric);
    }
  }
  class Timer {
    #id = ++nextTimer;
    repeats = false;
    timeInterval = 0;
    static schedule(timeInterval,repeats,callback) {
      const timer = new Timer();
      timer.timeInterval = timeInterval;
      timer.repeats = repeats;
      timer.schedule(callback);
      return timer;
    }
    schedule(callback) {
      if (typeof callback !== 'function') throw new Error('Timer.schedule requires a callback');
      const delay = Number(this.timeInterval);
      if (!Number.isFinite(delay) || delay<0) throw new Error('Timer.timeInterval must be a non-negative number of milliseconds');
      if (!scheduleTimer(this.#id,delay,this.repeats ? 1 : 0)) throw new Error('Timer cannot be scheduled after completion or above the timer limit');
      timerCallbacks.set(this.#id,{callback,repeats:Boolean(this.repeats)});
    }
    invalidate() {
      timerCallbacks.delete(this.#id);
      cancelTimer(this.#id);
    }
  }
  function timerFired(id) {
    const timer = timerCallbacks.get(id);
    if (!timer) return;
    if (!timer.repeats) timerCallbacks.delete(id);
    return timer.callback();
  }
  function unavailable(operation,detail) {
    const message = operation+' is unavailable in Studio. '+detail;
    warn(message);
    return new Error(message);
  }
  function unavailableClass(name,detail,staticMethods,instanceMethods,setupMethods = [],syncMethods = []) {
    class Unavailable {
      constructor() { return supported(this,name); }
    }
    for (const method of staticMethods) Unavailable[method] = async () => { throw unavailable(name+'.'+method,detail); };
    for (const method of instanceMethods) Unavailable.prototype[method] = async () => { throw unavailable(name+'.'+method,detail); };
    for (const method of setupMethods) Unavailable.prototype[method] = () => { unavailable(name+'.'+method,detail); };
    for (const method of syncMethods) Unavailable.prototype[method] = () => { throw unavailable(name+'.'+method,detail); };
    return supported(Unavailable,name);
  }
  const WebView = unavailableClass('WebView','Embedded web pages require a Scriptable device. Use Request for HTTP data.',
    ['loadURL','loadHTML','loadFile'],['loadURL','loadHTML','loadFile','loadRequest','evaluateJavaScript','getHTML','waitForLoad','present']);
  const Alert = unavailableClass('Alert','Interactive dialogs require a Scriptable app run.',
    [],['present','presentAlert','presentSheet'],['addAction','addDestructiveAction','addCancelAction','addTextField','addSecureTextField'],['textFieldValue']);
  const Notification = unavailableClass('Notification','Studio cannot schedule or access iOS notifications.',
    ['allPending','allDelivered','removePending','removeDelivered','removeAllPending','removeAllDelivered'],
    ['schedule','remove'],['setTriggerDate','setDailyTrigger','setWeeklyTrigger','addAction']);
  const Calendar = unavailableClass('Calendar','This preview has no access to device calendars.',
    ['defaultForEvents','defaultForReminders','forEvents','forReminders','forEventsByTitle','forRemindersByTitle',
      'createForReminders','findOrCreateForReminders','presentPicker'],['save','remove'],[],['supportsAvailability']);
  const CalendarEvent = unavailableClass('CalendarEvent','This preview has no access to device calendar events.',
    ['today','tomorrow','yesterday','thisWeek','nextWeek','lastWeek','between'],['save','remove','presentCreate','presentEdit'],
    ['addRecurrenceRule','removeAllRecurrenceRules']);
  const Location = supported({
    current:async () => { throw unavailable('Location.current','This preview has no device location. Pass test coordinates as input.'); },
    reverseGeocode:async () => { throw unavailable('Location.reverseGeocode','This preview has no native geocoding service.'); }
  },'Location');
  for (const accuracy of ['Best','HundredMeters','Kilometer','TenMeters','ThreeKilometers']) {
    Location['setAccuracyTo'+accuracy] = () => { unavailable('Location.setAccuracyTo'+accuracy,'Studio has no device location.'); };
  }
  const Script = supported({
    setWidget:value => { widget = value; },
    complete:() => { timerCallbacks.clear(); completeRun(); },
    name:() => env.name,
    setShortcutOutput:() => { unavailable('Script.setShortcutOutput','Studio does not run as an iOS Shortcuts action.'); }
  },'Script');
  const config = Object.freeze({runsInWidget:true,runsInApp:false,runsWithSiri:false,runsInAccessoryWidget:env.family.startsWith('accessory'),
    widgetFamily:env.family, runsInStudio:true,demoMode:env.demo});
  const args = {widgetParameter:env.parameter,queryParameters:{},plainTexts:[],images:[],fileURLs:[],urls:[],
    shortcutParameter:null,studioMetrics:env.metrics};
  function log(level, values) {
    if (logs.length >= 200) return;
    logs.push({level,text:values.map(value => {
      if(typeof value==='string') return value;
      try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
    }).join(' ').slice(0,4000)});
  }
  Object.assign(globalThis, {Color,Font,Size,Rect,Point,LinearGradient,Path,DrawContext,SFSymbol,WidgetText,WidgetImage,WidgetDate,
    WidgetStack,ListWidget,Request,FileManager,Keychain,Device,DateFormatter,RelativeDateTimeFormatter,Data,Image,Timer,
    Script,config,args,importModule,module:Object.defineProperty({exports:{}},'filename',{value:env.name+'.js',enumerable:true}),
    WebView,Notification,Alert,Location,Calendar,CalendarEvent,
    log:(...v)=>log('log',v),logWarning:(...v)=>log('warn',v),logError:(...v)=>log('error',v),
    console:Object.freeze({log:(...v)=>log('log',v),info:(...v)=>log('info',v),warn:(...v)=>log('warn',v),
      error:(...v)=>log('error',v),logError:(...v)=>log('error',v)}),
    __timerFired:timerFired,
    __result:() => JSON.stringify({widget,logs,warnings:[...warnings],state:{files,keys},keyValues:[...keyValues]})
  });
})();
