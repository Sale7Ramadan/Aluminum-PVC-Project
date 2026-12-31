// الهدف: إدارة كتالوج الأنظمة والقطاعات الخاص بالورشة.
// Purpose: Manage the workshop profile catalogue.
import type {SystemSnapshot} from '../drawing-engine/model/design-v2';

export interface CatalogProfile {
  code:string; name:string; shape:number; active:boolean;
  face:number|null; depth:number|null; wall:number|null;
  weight:number|null; length:number|null; price:number|null;
}
export const roles = [
  ['frame','الإطار'],['divider','القاطع'],['sash','الدرفة'],['sliding','السحّاب'],['bead','حلية الزجاج']
] as const;
export type CatalogSystem = Record<typeof roles[number][0],string> & {name:string; material:string; active:boolean};
export const groups = [
  ['glass','الزجاج','نوع زجاج','م²'],
  ['hardware','الإكسسوارات','إكسسوار','قطعة'],
  ['seal','الجوانات والربلات','جوان أو ربلة','متر'],
  ['steel','حديد التقوية','حديد تقوية','متر'],
  ['finish','الألوان والتشطيبات','تشطيب','م²']
] as const;
export type SupplyKind = typeof groups[number][0];
export interface Supply {
  kind:SupplyKind;
  name:string;
  unit:string;
  price:number|null;
  active:boolean;
  code:string;
  notes:string;
  color:string|null;
  thickness:number|null;
  width:number|null;
  height:number|null;
  length:number|null;
  weight:number|null;
}

export function newSupply(group:typeof groups[number]):Supply {
  const [kind,,,unit] = group;
  return {kind,unit,name:'',price:null,active:true,code:'',notes:'',
    color:kind==='glass' ? '#b3ddf2' : kind==='finish' ? '#869fac' : null,
    thickness:null,width:null,height:null,length:null,weight:null};
}

export interface Catalog {revision:number; supplies?:Supply[] | null; profiles:CatalogProfile[]; systems:CatalogSystem[]}

export function blankProfile(): CatalogProfile {
  return {code:'', name:'', shape:1, active:true, face:null, depth:null, wall:null, weight:null, length:null, price:null};
}

// ALTEST PS50 pp. 9–12. Only codes and theoretical weights are manufacturer data.
export function starter(): Catalog {
  const rows = [
    [1500,1989,1],[1507,1496,2],[1504,1014,3],[1503,1098,4],
    [1506,239,5],[1509,208,6],[1508,414,7],[1511,1067,8],[1510,1014,9]
  ];
  return {revision:0, profiles:rows.map(([code, grams, shape]) => ({
    ...blankProfile(), code:String(code), name:'ALTEST PS50 · '+code, weight:grams/1000, shape
  })), systems:[{name:'PS50 · تجربة', material:'ألمنيوم', active:true,
    frame:'1500',divider:'1506',sash:'1508',sliding:'1509',bead:'1504'}]};
}

export function snapshot(catalog:Catalog, system:CatalogSystem): SystemSnapshot {
  const part = (code:string) => {
    const p = catalog.profiles.find(item => item.code === code)!;
    return {code, shape:p.shape, face:p.face ?? null};
  };
  return {name:system.name, frame:part(system.frame),divider:part(system.divider),
    sash:part(system.sash),sliding:part(system.sliding),bead:part(system.bead)};
}
