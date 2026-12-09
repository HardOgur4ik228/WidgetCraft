import type { Family } from '../src/api';
export type DeviceId = 'iphone-15'|'iphone-se'|'iphone-15-pro-max'|'ipad-pro-11'|'ipad-pro-129';
export interface WidgetSize {width:number;height:number}
export interface DeviceProfile extends WidgetSize {
  id:DeviceId; label:string; kind:'phone'|'tablet'; scale:number; camera:'island'|'none'|'dot';
  lockTop:number; accessoryTop:number; sizes:Readonly<Partial<Record<Family,WidgetSize>>>;
}
export interface Placement {id:string;label:string;x:number;y:number}
export interface PlacedWidget {id:string;family:Family;slot:string}
export const iphone15: WidgetSize;
export const devices: readonly DeviceProfile[];
export function deviceProfile(id?:unknown): DeviceProfile;
export function widgetSizeFor(family:Family,device?:DeviceId): WidgetSize|undefined;
export function placementsFor(family:Family,device?:DeviceId): Placement[];
export function openPlacements(family:Family,device:DeviceId,items:readonly PlacedWidget[],except?:string): Placement[];

