export type DesktopScript={name:string;source:string};
export type DesktopBridge={
  platform:'win32'; controls:'overlay';
  openScript():Promise<DesktopScript|null>;
  saveScript(input:DesktopScript):Promise<boolean>;
  savePng(input:{name:string;dataUrl:string}):Promise<boolean>;
  readDroppedScript(file:File):Promise<DesktopScript>;
  setTheme?(theme:'light'|'dark'|'oled'):Promise<void>;
};
declare global { interface Window { widgetCraftDesktop?:DesktopBridge } }
export const desktop=window.widgetCraftDesktop;
