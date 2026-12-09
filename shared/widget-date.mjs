const units = [
  ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400],
  ['hour', 3600], ['minute', 60], ['second', 1]
];

export function formatRelativeDate(value, reference, locale, numeric) {
  const delta = (value-reference)/1000;
  const [unit, seconds] = units.find(([,length]) => Math.abs(delta)>=length) ?? units.at(-1);
  return new Intl.RelativeTimeFormat(locale, {numeric}).format(Math.trunc(delta/seconds)||0, unit);
}

export function formatWidgetDate(value, style, now = Date.now()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  if (style==='time') return date.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  const delta = (date-now)/1000;
  let seconds=Math.floor(Math.abs(delta));
  if (style==='timer') {
    const hours=Math.floor(seconds/3600);
    const minutes=Math.floor((seconds%3600)/60);
    const tail=String(seconds%60).padStart(2,'0');
    return hours ? hours+':'+String(minutes).padStart(2,'0')+':'+tail : minutes+':'+tail;
  }
  if (style==='relative' || style==='offset') {
    const parts=[];
    for (const [unit,length] of units) {
      if (seconds<length && unit!=='second') continue;
      const count=Math.floor(seconds/length);
      if (count || !parts.length) parts.push(count+' '+unit+(count===1?'':'s'));
      seconds%=length;
      if (style==='offset' || parts.length===2 || !seconds) break;
    }
    return (style==='offset' ? delta<0?'-':'+' : '')+parts.join(', ');
  }
  return date.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
}
