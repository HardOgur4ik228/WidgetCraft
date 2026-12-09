const hello = [
  '// Your first Scriptable widget.',
  'const widget = new ListWidget();',
  'widget.setPadding(18, 19, 16, 19);',
  '',
  'const gradient = new LinearGradient();',
  'gradient.colors = [new Color("#24204c"), new Color("#7252e8")];',
  'gradient.locations = [0, 1];',
  'gradient.startPoint = new Point(0, 0);',
  'gradient.endPoint = new Point(1, 1);',
  'widget.backgroundGradient = gradient;',
  '',
  'const top = widget.addStack();',
  'top.centerAlignContent();',
  'const icon = top.addImage(SFSymbol.named("sparkles").image);',
  'icon.imageSize = new Size(17, 17);',
  'icon.tintColor = new Color("#ddd0ff");',
  'top.addSpacer(7);',
  'const label = top.addText("SCRIPTABLE STUDIO");',
  'label.font = Font.semiboldSystemFont(10);',
  'label.textColor = new Color("#ddd0ff");',
  '',
  'widget.addSpacer();',
  'const title = widget.addText("Hello, World!");',
  'title.font = Font.boldSystemFont(29);',
  'title.textColor = Color.white();',
  'widget.addSpacer(4);',
  'const subtitle = widget.addText("My first Scriptable widget");',
  'subtitle.font = Font.mediumSystemFont(12);',
  'subtitle.textColor = new Color("#e3d9ff");',
  '',
  'Script.setWidget(widget);',
  'Script.complete();'
].join('\n');

const card = (title, first, last) => [
  'const widget = new ListWidget();',
  'widget.setPadding(15, 17, 15, 17);',
  'const gradient = new LinearGradient();',
  'gradient.colors = [new Color("' + first + '"), new Color("' + last + '")];',
  'gradient.locations = [0, 1];',
  'gradient.startPoint = new Point(0, 0);',
  'gradient.endPoint = new Point(1, 1);',
  'widget.backgroundGradient = gradient;',
  'function line(value, size = 13, bold = false) {',
  '  const text = widget.addText(String(value));',
  '  text.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);',
  '  text.textColor = Color.white();',
  '  text.lineLimit = 1;',
  '  widget.addSpacer(4);',
  '}',
  'line("' + title + '", 18, true);',
  'widget.addSpacer(6);',
  'const demo = config.runsInStudio && config.demoMode;',
  ''
].join('\n');

const previews = {
  hello:['Getting started','#4e388d','Hello, World!','Your first widget'],
  weather:['Everyday','#224b78','Local forecast','Conditions · Daily range'],
  calendar:['Productivity','#75354e','Today’s agenda','Events and start times'],
  clock:['Everyday','#29455e','Local time','Day and date'],
  github:['Developer','#343d59','Public profile','Repositories · Followers'],
  pc:['System','#244a85','System monitor','CPU · RAM'],
  countdown:['Productivity','#67408b','Time remaining','Your next event'],
  battery:['System','#1d6959','Battery level','Charge status'],
  cs2:['Gaming','#834220','Recent matches','Opponent and score'],
  steam:['Gaming','#1d526a','Steam profile','Public game activity'],
  codex:['Developer','#56377a','Token usage','Local Codex sessions'],
  school:['Productivity','#23695e','Weekly timetable','Today’s classes']
};

function template(id,name,file,description,source,setup) {
  const [category,color,headline,detail]=previews[id];
  return {id,name,file,description,source,setup,category,preview:{color,headline,detail}};
}

function tile(title,start,end,body) {
  return `const widget = new ListWidget();
const family = config.widgetFamily;
const compact = family === "accessoryCircular" || family === "accessoryInline" || family === "accessoryRectangular";
const demo = config.runsInStudio && config.demoMode;
const gradient = new LinearGradient();
gradient.colors = [new Color(${JSON.stringify(start)}), new Color(${JSON.stringify(end)})];
gradient.locations = [0, 1];
gradient.startPoint = new Point(0, 0);
gradient.endPoint = new Point(1, 1);
widget.backgroundGradient = gradient;
if (!compact) widget.setPadding(16, 16, 16, 16);
function format(text, size, bold) {
  text.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  text.textColor = Color.white();
  text.lineLimit = 1;
  if (family === "accessoryCircular") text.centerAlignText();
  return text;
}
function line(value, size = 12, bold = false) {
  return format(widget.addText(String(value)), size, bold);
}
if (!compact) {
  line(${JSON.stringify(title)}, 14, true);
  widget.addSpacer();
}

${body.trim()}

Script.setWidget(widget);
Script.complete();`;
}

const essentials = [
  template('weather','Weather','weather.js','Current conditions and daily highs and lows from Open-Meteo.',
    tile('Weather','#152d54','#3973a6',String.raw`
const conditions = code => {
  if (code === 0) return "Clear";
  if ([1, 2, 3].includes(code)) return "Cloudy";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55, 56, 57].includes(code)) return "Drizzle";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "Rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "Conditions unavailable";
};
try {
  const place = args.widgetParameter
    ? JSON.parse(args.widgetParameter)
    : {name:"Tallinn", latitude:59.437, longitude:24.754};
  if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude) ||
      Math.abs(place.latitude)>90 || Math.abs(place.longitude)>180) throw new Error("Invalid coordinates");
  const unit = place.unit === "fahrenheit" ? "fahrenheit" : "celsius";
  let forecast;
  if (demo) forecast = {current:{temperature_2m:18, weather_code:2}, daily:{temperature_2m_max:[20],temperature_2m_min:[13]}};
  else {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + place.latitude + "&longitude=" + place.longitude +
      "&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1&temperature_unit=" + unit;
    const request = new Request(url);
    forecast = await request.loadJSON();
    if (request.response.statusCode !== 200 || !Number.isFinite(forecast.current?.temperature_2m)) throw new Error("Forecast unavailable");
  }
  const temperature = unit === "fahrenheit" && demo ? forecast.current.temperature_2m * 9 / 5 + 32 : forecast.current.temperature_2m;
  const reading = Math.round(temperature) + "°" + (unit === "fahrenheit" ? "F" : "C");
  const condition = conditions(forecast.current.weather_code);
  if (family === "accessoryInline") line(reading + " · " + condition);
  else {
    line(reading, compact ? 19 : 31, true);
    line((place.name ? place.name + " · " : "") + condition);
    let high = forecast.daily?.temperature_2m_max?.[0], low = forecast.daily?.temperature_2m_min?.[0];
    if (demo && unit === "fahrenheit") { high = high * 9 / 5 + 32; low = low * 9 / 5 + 32; }
    if (!compact && Number.isFinite(high) && Number.isFinite(low)) line("H " + Math.round(high) + "°  L " + Math.round(low) + "°");
  }
  if (!config.runsInStudio) widget.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
} catch (error) {
  console.warn(error.message);
  line("Weather unavailable");
}
`),'Defaults to a live forecast for Tallinn. Set the widget parameter to JSON with name, latitude, longitude and optional unit (“fahrenheit” or “celsius”). Forecast data by Open-Meteo.'),
  template('calendar','Calendar','calendar.js','Today’s date and events from your iPhone calendar or a Studio snapshot.',
    tile('Calendar','#4b2646','#9a4257',String.raw`
const today = new Date();
const dateFormat = new DateFormatter();
dateFormat.dateFormat = "EEE, MMM d";
const day = dateFormat.string(today);
if (family !== "accessoryInline") line(day, compact ? 12 : 22, true);
try {
  let agenda;
  if (demo) agenda = [{title:"Design review", time:"10:00"},{title:"Weekly planning",time:"14:30"}];
  else if (args.widgetParameter) {
    agenda = JSON.parse(args.widgetParameter);
    if (!Array.isArray(agenda) || agenda.some(event => typeof event?.title !== "string")) throw new Error("Invalid calendar snapshot");
  } else if (typeof CalendarEvent !== "undefined") {
    dateFormat.dateFormat = "HH:mm";
    const events = await CalendarEvent.today();
    agenda = events.sort((left,right) => left.startDate - right.startDate).map(event => ({
      title:event.title, time:event.isAllDay ? "All day" : dateFormat.string(event.startDate)
    }));
  }
  if (family === "accessoryInline") line(day + (agenda?.length ? " · " + agenda[0].title : ""));
  else if (!agenda) line("Calendar access on iOS");
  else if (!agenda.length) line("No events today");
  else {
    for (const event of agenda.slice(0, compact ? 1 : family === "small" ? 2 : 5)) {
      line((event.time ? event.time + "  " : "") + event.title);
    }
  }
} catch (error) {
  console.warn(error.message);
  line(family === "accessoryInline" ? day : "Calendar unavailable");
}
`),'On iPhone, grant Scriptable permission to read calendars. In Studio, optionally supply an event array such as [{"time":"10:00","title":"Design review"}].'),
  template('clock','Clock','clock.js','Local time and date with optional 12-hour display.',
    tile('Local Time','#122d40','#376274',String.raw`
const now = new Date();
const clock = new DateFormatter();
clock.dateFormat = args.widgetParameter === "12h" ? "h:mm a" : "HH:mm";
line(clock.string(now), compact ? 17 : family === "small" ? 28 : 39, true);
if (family !== "accessoryInline") {
  clock.dateFormat = compact ? "EEE" : "EEEE, MMM d";
  line(clock.string(now));
}
if (!config.runsInStudio) widget.refreshAfterDate = new Date(Math.ceil((Date.now() + 1000) / 60000) * 60000);
`),'Shows local time at the latest widget refresh. Use the widget parameter 12h for a 12-hour clock.'),
  template('github','GitHub Stats','github-stats.js','Repositories, followers and following counts for a public GitHub account.',
    tile('GitHub Stats','#242839','#4c4a73',String.raw`
const account = String(args.widgetParameter || "octocat").trim();
try {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/.test(account)) throw new Error("Enter a GitHub username");
  let profile;
  if (demo) profile = {login:"example",public_repos:24,followers:120,following:16};
  else {
    const request = new Request("https://api.github.com/users/" + encodeURIComponent(account));
    request.headers = {Accept:"application/vnd.github+json", "User-Agent":"WidgetCraft"};
    profile = await request.loadJSON();
    if (request.response.statusCode !== 200 || !profile.login || !Number.isFinite(profile.public_repos)) throw new Error("GitHub profile unavailable");
    widget.url = "https://github.com/" + encodeURIComponent(profile.login);
  }
  if (family === "accessoryInline") line(profile.login + " · " + profile.public_repos + " repos");
  else {
    line(profile.login, compact ? 14 : 22, true);
    line(profile.public_repos + " repos · " + profile.followers + " followers");
    if (!compact) line("Following " + profile.following);
  }
  if (!config.runsInStudio) widget.refreshAfterDate = new Date(Date.now() + 60 * 60 * 1000);
} catch (error) {
  console.warn(error.message);
  line("GitHub profile unavailable");
}
`),'Set the widget parameter to a public GitHub username. Defaults to GitHub’s octocat account. No token is required.'),
  template('countdown','Countdown','countdown.js','Days until an event, with a timer during the final 24 hours.',
    tile('Countdown','#3b285d','#754e9b',String.raw`
try {
  const now = new Date();
  let target = new Date(now.getFullYear()+1, 0, 1);
  let title = "New Year";
  if (demo) { target = new Date(+now + 18 * 86400000); title = "Launch day"; }
  else if (args.widgetParameter) {
    const [day,label] = args.widgetParameter.split("|");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Use YYYY-MM-DD|Name");
    const [year,month,date] = day.split("-").map(Number);
    target = new Date(0);
    target.setHours(0,0,0,0);
    target.setFullYear(year, month-1, date);
    if (target.getFullYear()!==year || target.getMonth()!==month-1 || target.getDate()!==date) throw new Error("Invalid date");
    title = label?.trim() || "Your event";
  }
  const remaining = target - now;
  const days = Math.ceil(remaining / 86400000);
  if (family === "accessoryInline") line(title + " · " + (remaining > 0 ? days + "d" : "Reached"));
  else {
    if (remaining > 0 && remaining < 86400000) {
      const timer = format(widget.addDate(target), compact ? 16 : 26, true);
      timer.applyTimerStyle();
    } else line(remaining > 0 ? days + (days === 1 ? " day" : " days") : "Reached", compact ? 16 : 26, true);
    line(title);
    if (!compact) {
      const dateFormat = new DateFormatter();
      dateFormat.dateFormat = "MMM d, yyyy";
      line(dateFormat.string(target));
    }
  }
  if (!config.runsInStudio) widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
} catch (error) {
  console.warn(error.message);
  line("Use YYYY-MM-DD|Name");
}
`),'Set the widget parameter to a local calendar date and name, for example 2028-06-01|Launch. Defaults to the upcoming New Year.'),
  template('battery','Battery','battery.js','Your iPhone or iPad’s battery level and charging status.',
    tile('Battery','#134443','#287d66',String.raw`
const level = demo ? 0.78 : Device.batteryLevel();
if (!Number.isFinite(level) || level < 0 || level > 1) line("Battery unavailable");
else {
  const percent = Math.round(level * 100);
  const charging = demo || Device.isCharging();
  if (family === "accessoryInline") line(percent + "%" + (charging ? " · Charging" : " battery"));
  else {
    line(percent + "%", compact ? 20 : 32, true);
    if (!compact) {
      const track = widget.addStack();
      track.size = new Size(108, 6);
      track.cornerRadius = 3;
      track.backgroundColor = new Color("ffffff", 0.25);
      if (percent > 0) {
        const fill = track.addStack();
        fill.size = new Size(108 * level, 6);
        fill.cornerRadius = 3;
        fill.backgroundColor = new Color(percent < 20 ? "ffc69b" : "adf3d9");
      }
      widget.addSpacer(5);
    }
    line(charging ? "Charging" : percent === 100 ? "Fully charged" : "On battery");
  }
}
`),'Reads the device’s real battery level in Scriptable on iOS. Studio displays an unavailable state if no device battery is exposed.'),
];

export const templates = [
  template('hello','Hello World','hello-world.js','A gradient, nested stack and your first lines of Scriptable.',hello,'No configuration required.'),
  ...essentials,
  template('cs2','CS2 Match History','cs2-match-history.js','Recent Counter-Strike 2 results from FACEIT.',
    card('CS2 Match History','#201e23','#9e471d') + [
    'const id = args.widgetParameter;',
    'const key = "FACEIT_API_KEY";',
    'try {',
    '  let matches;',
    '  if (demo) matches = [{ teams:{faction1:{nickname:"North"},faction2:{nickname:"South"}},results:{score:{faction1:13,faction2:9}} }];',
    '  else if (!id || !Keychain.contains(key)) line("Set FACEIT player ID and Keychain key.");',
    '  else {',
    '    const req = new Request("https://open.faceit.com/data/v4/players/" + encodeURIComponent(id) + "/history?game=cs2&limit=3");',
    '    req.headers = { Authorization: "Bearer " + Keychain.get(key) };',
    '    const data = await req.loadJSON();',
    '    if (req.response.statusCode !== 200) throw new Error("FACEIT HTTP " + req.response.statusCode);',
    '    matches = data.items;',
    '  }',
    '  if (matches) {',
    '    if (!matches.length) line("No recent FACEIT matches.");',
    '    for (const match of matches.slice(0, config.widgetFamily === "small" ? 1 : 3)) {',
    '      const {faction1:a,faction2:b} = match.teams;',
    '      const score = match.results?.score;',
    '      line(a.nickname + "  " + (score ? score.faction1 + ":" + score.faction2 : "vs") + "  " + b.nickname);',
    '    }',
    '  }',
    '} catch (error) { console.error(error.message); line("FACEIT data unavailable"); }',
    'Script.setWidget(widget); Script.complete();'
    ].join('\n'),'Set the FACEIT player UUID as Widget parameter and save FACEIT_API_KEY under Keychain.'),
  template('steam','Steam Profile','steam-profile.js','Public Steam profile details through the Steam Web API.',
    card('Steam Profile','#132838','#276783') + [
    'const id = args.widgetParameter;',
    'const key = "STEAM_API_KEY";',
    'try {',
    '  let player;',
    '  if (demo) player = {personaname:"Demo player",gameextrainfo:"Counter-Strike 2"};',
    '  else if (!id || !Keychain.contains(key)) line("Set SteamID64 and Keychain key.");',
    '  else {',
    '    const req = new Request("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?steamids=" + encodeURIComponent(id) + "&key=" + encodeURIComponent(Keychain.get(key)));',
    '    const data = await req.loadJSON();',
    '    if (req.response.statusCode !== 200) throw new Error("Steam HTTP " + req.response.statusCode);',
    '    player = data.response?.players?.[0];',
    '    if (!player) line("No matching Steam profile.");',
    '  }',
    '  if (player) {',
    '    line(player.personaname, 21, true);',
    '    line(player.gameextrainfo ? "Playing " + player.gameextrainfo : "No public game activity");',
    '    if (player.avatarfull) {',
    '      const avatar = widget.addImage(await new Request(player.avatarfull).loadImage());',
    '      avatar.imageSize = new Size(26,26); avatar.cornerRadius = 5;',
    '    }',
    '  }',
    '} catch (error) { console.error(error.message); line("Steam data unavailable"); }',
    'Script.setWidget(widget); Script.complete();'
    ].join('\n'),'Set the SteamID64 as Widget parameter and save STEAM_API_KEY under Keychain.'),
  template('codex','Codex Usage','codex-usage.js','Token totals from local Codex sessions, with an optional JSON snapshot.',
    card('Codex Usage','#201733','#6845a1') + [
    'try {',
    '  const data = demo ? {available:true,sessions:4,total:42810,output:6030,windowDays:7} :',
    '    args.widgetParameter ? JSON.parse(args.widgetParameter) : args.studioMetrics;',
    '  if (data?.available) {',
    '    line(Number(data.total).toLocaleString() + " tokens", 23, true);',
    '    line(data.sessions + " sessions  ·  " + data.windowDays + " days");',
    '  } else line("Enable local metrics or add a JSON snapshot.");',
    '} catch (error) { console.error(error.message); line("Invalid usage snapshot"); }',
    'Script.setWidget(widget); Script.complete();'
    ].join('\n'),'Enable Local metrics in preview settings to read Codex token counts. On iPhone, set a JSON snapshot as the widget parameter.'),
  template('school','School Timetable','school-timetable.js','Today’s classes from your own weekly JSON timetable.',
    card('School Timetable','#163b38','#28816e') + [
    'try {',
    '  const fmt = new DateFormatter(); fmt.dateFormat = "EEEE";',
    '  const day = fmt.string(new Date());',
    '  line(day, 13);',
    '  const schedule = demo ? {[day]:["09:00  Mathematics","10:15  Physics","11:30  English"]} :',
    '    args.widgetParameter ? JSON.parse(args.widgetParameter) : null;',
    '  if (!schedule) line("Add weekly JSON as Widget parameter.");',
    '  else if (!schedule[day]?.length) line("No classes scheduled.");',
    '  else for (const subject of schedule[day].slice(0, config.widgetFamily === "small" ? 2 : 5)) line(subject);',
    '} catch (error) { console.error(error.message); line("Invalid timetable JSON"); }',
    'Script.setWidget(widget); Script.complete();'
    ].join('\n'),'Use JSON keyed by English weekday, for example {"Monday":["09:00 Mathematics"]}.'),
  template('pc','PC Monitor','pc-monitor.js','System monitoring with live CPU and memory measurements from this Windows PC.',
    card('PC Monitor','#152546','#3969ae') + [
    'try {',
    '  const data = demo ? {cpu:23,memory:61,ramGB:32,cores:12} :',
    '    args.widgetParameter ? JSON.parse(args.widgetParameter) : args.studioMetrics;',
    '  if (data) {',
    '    line("CPU     " + data.cpu + "%", 21, true);',
    '    line("RAM    " + data.memory + "% of " + data.ramGB + " GB");',
    '  } else line("Enable local metrics or add a JSON snapshot.");',
    '} catch (error) { console.error(error.message); line("Invalid metrics snapshot"); }',
    'Script.setWidget(widget); Script.complete();'
    ].join('\n'),'Enable Local metrics in preview settings. On iPhone, this template accepts a JSON snapshot with cpu, memory, and ramGB.')
];
