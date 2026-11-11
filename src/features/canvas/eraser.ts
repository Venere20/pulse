import type { Stroke } from './protocol';
import { validErasures } from './protocol';
import { strokeAtPoint } from './tools';

export const ERASER_RADIUS = 20;
function distance(x: number, y: number, cut: number[]) {
  const [a,b,c,d] = cut, length = (c-a)**2+(d-b)**2;
  const t=length?Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/length)):0;
  return Math.hypot(x-a-t*(c-a),y-b-t*(d-b));
}
function contains(a: number[], b: number[]) {
  return a[4]>=b[4] && Math.max(distance(b[0],b[1],a),distance(b[2],b[3],a))<=a[4]-b[4]+1e-9;
}
function joined(a: number[], b: number[]): number[] | null {
  if(a[4]!==b[4])return null;
  const dx=a[2]-a[0],dy=a[3]-a[1],length=dx*dx+dy*dy;
  if(!length)return null;
  if(Math.abs(dx*(b[1]-a[1])-dy*(b[0]-a[0]))>1e-9||Math.abs(dx*(b[3]-a[1])-dy*(b[2]-a[0]))>1e-9)return null;
  const p=((b[0]-a[0])*dx+(b[1]-a[1])*dy)/length,q=((b[2]-a[0])*dx+(b[3]-a[1])*dy)/length;
  if(Math.max(p,q)<0||Math.min(p,q)>1)return null;
  const points=[[0,a[0],a[1]],[1,a[2],a[3]],[p,b[0],b[1]],[q,b[2],b[3]]].sort((x,y)=>x[0]-y[0]);
  return [points[0][1],points[0][2],points[3][1],points[3][2],a[4]];
}
/** Exact containment/collinear compaction: never enlarge a curved erasure. */
export function mergeErasures(existing: number[], cuts: number[]): number[] {
  if(!validErasures(existing)||!validErasures(cuts))throw Error('Cancellazione non valida');
  let rows: number[][]=[];
  for(let i=0;i<existing.length+cuts.length;i+=5){
    let cut=(i<existing.length?existing.slice(i,i+5):cuts.slice(i-existing.length,i-existing.length+5));
    let covered=false;
    for(let j=0;j<rows.length;){
      if(contains(rows[j],cut)){covered=true;break;}
      const merged=joined(rows[j],cut);
      if(contains(cut,rows[j])||merged){if(merged)cut=merged;rows.splice(j,1);j=0;}else j++;
    }
    if(!covered)rows.push(cut);
  }
  if(rows.length>1024)throw Error('Limite della gomma raggiunto: salva il disegno e pulisci la lavagna per continuare.');
  return rows.flat();
}
export function appendErasures(stroke: Stroke, cuts: number[]): Stroke {
  if (!validErasures(cuts)) return stroke;
  try { const next=mergeErasures(stroke.erasures??[],cuts);return next.length===(stroke.erasures?.length??0)&&next.every((v,i)=>v===stroke.erasures![i])?stroke:{...stroke,erasures:next}; }
  catch { return stroke; } // An invalid/oversized remote packet never breaks drawing.
}
/** A sweep covers the gaps between input samples without splitting or smoothing the original line again. */
export function erasePortion(stroke: Stroke, owner: string, cut: number[]): Stroke {
  if (stroke.author !== owner || cut.length !== 5 || !validErasures(cut)) return stroke;
  const [ax, ay, bx, by, radius] = cut, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 8));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < stroke.points.length; i += 2) {
    minX = Math.min(minX, stroke.points[i]); maxX = Math.max(maxX, stroke.points[i]);
    minY = Math.min(minY, stroke.points[i + 1]); maxY = Math.max(maxY, stroke.points[i + 1]);
  }
  const reach = radius + stroke.width * (stroke.brush === 'neon' ? 1.5 : 0.5);
  if (maxX < Math.min(ax, bx) - reach || minX > Math.max(ax, bx) + reach || maxY < Math.min(ay, by) - reach || minY > Math.max(ay, by) + reach) return stroke;
  let touches = false;
  for (let i = 0; i <= steps; i++) {
    const x = ax + (bx - ax) * i / steps, y = ay + (by - ay) * i / steps;
    if (!touches && strokeAtPoint([stroke], owner, x, y, radius + (stroke.brush === 'neon' ? stroke.width : 0))) touches = true;
  }
  if(!touches)return stroke;
  const next=mergeErasures(stroke.erasures??[],cut);
  return next.length===(stroke.erasures?.length??0)&&next.every((v,i)=>v===stroke.erasures![i])?stroke:{...stroke,erasures:next};
}
/** Filled round-ended capsule, shared by SVG masking and HTML canvas clipping. */
export function eraserPath(cut: number[]): string {
  const [ax, ay, bx, by, radius] = cut, angle = Math.atan2(by - ay, bx - ax), nx = Math.sin(angle) * radius, ny = -Math.cos(angle) * radius;
  if (ax === bx && ay === by) return `M${ax - radius} ${ay} a${radius} ${radius} 0 1 0 ${radius * 2} 0 a${radius} ${radius} 0 1 0 ${-radius * 2} 0 Z`;
  return `M${ax + nx} ${ay + ny} L${bx + nx} ${by + ny} A${radius} ${radius} 0 0 1 ${bx - nx} ${by - ny} L${ax - nx} ${ay - ny} A${radius} ${radius} 0 0 1 ${ax + nx} ${ay + ny} Z`;
}
