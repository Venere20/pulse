import { romeInstant } from './motis.js';
const parts = instant => Object.fromEntries(new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit' }).formatToParts(instant).map(p=>[p.type,p.value]));
const dayAt = instant => { const p=parts(instant);return `${p.year}-${p.month}-${p.day}`; };
const calendarDay = day => Date.parse(day+'T12:00:00Z');

/** Use an equivalent weekday from the current timetable, never the missing past feed. */
export function planningSchedule(original, now=Date.now(), continuation) {
  const today=dayAt(now);let serviceTime=original.time;
  if(continuation!==undefined){
    if(typeof continuation!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(continuation)||!Number.isFinite(Date.parse(continuation)))throw Error('Riferimento degli orari non valido');
    const age=calendarDay(dayAt(Date.parse(continuation)))-calendarDay(today);
    if(age>=0&&age<=14*86400000)serviceTime=continuation;
  }
  if(serviceTime===original.time&&original.day<today){
    const weekday=new Date(calendarDay(original.day)).getUTCDay(),currentWeekday=new Date(calendarDay(today)).getUTCDay();
    const date=new Date(calendarDay(today)+((weekday-currentWeekday+7)%7)*86400000).toISOString().slice(0,10);
    serviceTime=romeInstant(date,original.hour);
  }
  return { original, config:{...original,time:serviceTime}, historical:serviceTime!==original.time, today };
}

/** Preserve elapsed travel times while putting the estimate on the memory's own date. */
export function historicalResult(value, schedule) {
  if(!schedule.historical)return value;
  const requestedTime=schedule.original.time,serviceTime=schedule.config.time;
  const offset=Date.parse(requestedTime)-Date.parse(serviceTime);
  const shift=instant=>instant&&Number.isFinite(Date.parse(instant))?new Date(Date.parse(instant)+offset).toISOString():instant;
  const basis={kind:'current-estimate',requestedTime,serviceTime,serviceDay:dayAt(Date.parse(serviceTime)),serverDay:schedule.today};
  const message=`Incontro passato: stima con gli orari attuali del ${basis.serviceDay.split('-').reverse().join('/')}, non ricostruzione delle corse storiche.`;
  return {...value,requestedTime,scheduleBasis:basis,notice:[message,value.notice].filter(Boolean).join(' '),options:value.options.map(option=>({
    ...option,start:shift(option.start),end:shift(option.end),scheduleBasis:basis,
    legs:option.legs.map(leg=>({...leg,start:shift(leg.start),end:shift(leg.end),realTime:false,
      ...(leg.timingSource==='realtime'?{timingSource:'current-schedule'}:{})})),
    ...(option.timing?{timing:{...option.timing,status:'estimated',messages:[message,...option.timing.messages]}}:{}),
  }))};
}
