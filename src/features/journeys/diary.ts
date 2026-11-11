import type { JourneyLeg } from './model';
import type { RouteOption, RoutePlace } from './routeOptions';

export type StageMode = 'walk' | 'metro' | 'train' | 'hydrofoil';
export interface DiaryStage { mode: StageMode; option: RouteOption }
export interface JourneyDiary {
  version: 1; key: string; day: string; hour: string;
  participants: string[]; direction: 'out' | 'back';
  points: RoutePlace[]; stages: DiaryStage[]; island: boolean; leg_ids: string[];
  saved_at?: string;
}
export const diaryKey = (people: string[], direction: string, day: string) => `${people.length === 2 ? 'shared' : people[0]}:${direction}:${day}`;
/** Keep only the chosen itinerary, never geometry or unused provider alternatives. */
export function diaryOption(option: RouteOption): RouteOption {
  return {
    meters: option.meters, seconds: option.seconds, start: option.start, end: option.end,
    complete: option.complete, uncertain: option.uncertain, cancelled: !!option.cancelled, checkedAt: option.checkedAt,
    ...(option.scheduleBasis?{scheduleBasis:{...option.scheduleBasis}}:{}),
    legs: option.legs.map(leg => ({ label: leg.label, mode: leg.mode, line: leg.line, from: leg.from, to: leg.to,
      start: leg.start, end: leg.end, seconds: leg.seconds, timingSource: leg.timingSource, frequencyMinutes: leg.frequencyMinutes })),
    ...(option.timing ? { timing: {
      complete: option.timing.complete, status: option.timing.status, walkingSeconds: option.timing.walkingSeconds,
      waitingSeconds: option.timing.waitingSeconds, initialWaitSeconds: option.timing.initialWaitSeconds,
      transferWaitSeconds: option.timing.transferWaitSeconds, aboardSeconds: option.timing.aboardSeconds,
      totalSeconds: option.timing.totalSeconds, transfers: option.timing.transfers,
      messages: option.timing.messages, references: option.timing.references,
    } } : {}),
  };
}
export function makeDiary(input: Omit<JourneyDiary, 'version' | 'key' | 'leg_ids'>, legs: JourneyLeg[]): JourneyDiary {
  const result: JourneyDiary = { ...input, version: 1, key: diaryKey(input.participants,input.direction,input.day),
    points: input.points.map(p => ({ name:p.name,lat:p.lat,lon:p.lon,stay:p.stay,kind:p.kind,providerId:p.providerId,category:p.category,subtitle:p.subtitle,modes:p.modes })),
    stages: input.stages.map(s=>({mode:s.mode,option:diaryOption(s.option)})),leg_ids:legs.map(l=>l.id) };
  const bytes=Array.from(JSON.stringify(result)).reduce((sum,char)=>{const code=char.codePointAt(0)!;return sum+(code<128?1:code<2048?2:code<65536?3:4);},0);
  if(bytes>64000)throw Error('Il ricordo del percorso contiene troppi dettagli. Dividi la giornata in meno tratte.');
  return result;
}
export function matchingDiary(records: JourneyDiary[], people: string[], direction: string, day?: string) {
  return records.filter(r=>r.version===1&&r.direction===direction&&r.participants.length===people.length&&people.every(p=>r.participants.includes(p))&&(!day||r.day===day))
    .sort((a,b)=>(b.saved_at??b.day).localeCompare(a.saved_at??a.day))[0];
}
