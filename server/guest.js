(() => {
  'use strict';
  const env = JSON.parse(__environment);
  const requestBridge = __request;
  const logs = [];
  const warnings = new Set();
  const files = Object.assign(Object.create(null), env.state.files);
  const keys = Object.assign(Object.create(null), env.state.keys);
  const keyValues = new Set(Object.values(keys));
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
    drawImageAtPoint(image, point) { this.drawImageInRect(image,new Rect(point.x,point.y,24,24)); }
    drawImageInRect(image, rect) { this.commands.push({kind:'image',image,rect}); }
    getImage() {
      warn('DrawContext uses approximate browser drawing and text metrics');
      return { kind:'drawing',size:this.size,commands:[...this.commands],opaque:this.opaque };
    }
  }
  class SFSymbol {
    constructor(name) { this.image = {kind:'symbol',name:String(name)}; }
    static named(name) {
      warn('SFSymbol uses Lucide equivalents; unknown symbols use a placeholder');
      return supported(new SFSymbol(name),'SFSymbol');
    }
    applyFont(font) { this.image.font = font; }
  }
  class WidgetText {
    constructor(text) {
      Object.assign(this,{type:'text',text:String(text),font:Font.systemFont(14),textColor:null,textOpacity:1,
        lineLimit:0,shadowColor:null,shadowRadius:0,shadowOffset:null,url:null,alignment:'start'});
      return supported(this,'WidgetText');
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
      if (!result.image) throw new Error('Expected a PNG, JPEG, GIF, WebP or AVIF response');
      return result.image;
    }
    async load() {
      const result = await this.loadResponse(true);
      return { toBase64String:() => result.base64, toRawString:() => result.text };
    }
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
      const p = cleanPath(path);
      if (!Object.hasOwn(files,p)) throw new Error('Virtual file not found: ' + p);
      return files[p];
    }
    writeString(path,value) { write(files,cleanPath(path),value); }
    writeImage(path,image) { this.writeString(path,JSON.stringify(image)); }
    readImage(path) { return JSON.parse(this.readString(path)); }
    createDirectory(path) { write(files,cleanPath(path) + '/',''); }
    listContents(path) {
      const p = cleanPath(path) + '/';
      return [...new Set(Object.keys(files).filter(key => key.startsWith(p) && key !== p).map(key => key.slice(p.length).split('/')[0]))];
    }
    remove(path) {
      const p = cleanPath(path);
      for(const key of Object.keys(files)) if(key===p || key.startsWith(p+'/')) delete files[key];
    }
    copy(from,to) { this.writeString(to,this.readString(from)); }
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
    isUsingDarkAppearance:() => env.dark, model:() => 'iPhone', name:() => 'iPhone 15',
    systemName:() => 'iOS', systemVersion:() => '17.0', screenScale:() => 3,
    screenSize:() => new Size(393,852), screenResolution:() => new Size(1179,2556),
    isPhone:() => true, isPad:() => false, locale:() => 'en_US', language:() => 'en',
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
  const Script = supported({setWidget:value => { widget = value; },complete:() => {},name:() => env.name},'Script');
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
  Object.assign(globalThis, {Color,Font,Size,Rect,Point,LinearGradient,Path,DrawContext,SFSymbol,WidgetText,WidgetImage,
    WidgetStack,ListWidget,Request,FileManager,Keychain,Device,DateFormatter,Script,config,args,
    console:Object.freeze({log:(...v)=>log('log',v),info:(...v)=>log('info',v),warn:(...v)=>log('warn',v),error:(...v)=>log('error',v)}),
    __result:() => JSON.stringify({widget,logs,warnings:[...warnings],state:{files,keys},keyValues:[...keyValues]})
  });
})();
