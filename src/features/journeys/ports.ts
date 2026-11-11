import type { RoutePlace } from './routeOptions';
export const ISCHIA_PORT: RoutePlace={name:'Ischia Porto',lat:40.7436008,lon:13.942932,stay:0,kind:'PLACE',providerId:'node/3073211991',category:'Porto',subtitle:'Ischia'};
export const BEVERELLO_PORT: RoutePlace={name:'Molo Beverello',lat:40.8388,lon:14.2548,stay:0,kind:'PLACE',category:'Porto',subtitle:'Napoli'};
export const SAN_MARCELLINO: RoutePlace={name:'San Marcellino–Frignano',lat:40.991456,lon:14.171978,stay:0,kind:'STOP',providerId:'it-trenitalia_09005',category:'Stazione ferroviaria',modes:['REGIONAL_RAIL']};
export function initialRoutePoints(who:'me'|'partner'|'both',direction:'out'|'back',myCity:string,partnerCity:string,central:RoutePlace):RoutePlace[]{
  if(who==='both')return[{...central}];
  const island=(city:string)=>/\bischia\b/i.test(city),rail=(city:string)=>/marcellino|frignano/i.test(city);
  const bySea=who==='me'?(island(myCity)||(!rail(myCity)&&!island(partnerCity))):(island(partnerCity)||(!rail(partnerCity)&&rail(myCity)));
  const points=bySea?[{...ISCHIA_PORT},{...BEVERELLO_PORT}]:[{...SAN_MARCELLINO},{...central}];
  return direction==='back'?points.reverse():points;
}
const near=(a:RoutePlace,b:RoutePlace)=>Math.abs(a.lat-b.lat)<=.005&&Math.abs(a.lon-b.lon)<=.005;
export const isHydrofoilRoute=(a:RoutePlace,b:RoutePlace)=>(near(a,ISCHIA_PORT)&&near(b,BEVERELLO_PORT))||(near(b,ISCHIA_PORT)&&near(a,BEVERELLO_PORT));
