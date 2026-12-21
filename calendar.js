'use strict';

// All meeting times in the planner use Korea time. Export UTC instants for calendars in other zones.
function calendarFile({title,date,minute,location,description,duration}) {
  const start=new Date(date+'T00:00:00+09:00').getTime()+minute*60000;
  const utc=value=>new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const escape=text=>text.replace(/[\\;,]/g,'\\$&').replace(/\r\n?|\n/g,'\\n').replace(/[\x00-\x1f\x7f]/g,' ');
  const encoder=new TextEncoder();
  function fold(line) {
    let result='',size=0;
    for(const ch of line) {
      const bytes=encoder.encode(ch).length;
      if(size+bytes>75) { result+='\r\n '; size=1; }
      result+=ch;
      size+=bytes;
    }
    return result;
  }
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Eodiseo//Meeting//KO','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:'+id+'@eodiseo','DTSTAMP:'+utc(Date.now()),'DTSTART:'+utc(start),Number.isInteger(duration) && duration>0?'DURATION:PT'+duration+'M':'DURATION:PT1H',
    'SUMMARY:'+escape(title),'LOCATION:'+escape(location),'DESCRIPTION:'+escape(description),
    'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
}
if(typeof module!=='undefined') module.exports=calendarFile;
