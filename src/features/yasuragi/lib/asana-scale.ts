/** Whole-canvas scale correction; never normalize the character bounding box. */
export const SCALE_CANVAS = 1536;
export const MIN_MARGIN = Math.ceil(SCALE_CANVAS * 0.05);
export type Bounds = { x:number; y:number; width:number; height:number };
export type ScaleTransform = { scalePercent:number; offsetX:number; offsetY:number };
export const DEFAULT_TRANSFORM: ScaleTransform = {scalePercent:100,offsetX:0,offsetY:0};
export function parseScaleTransform(value:unknown):ScaleTransform {
  if(typeof value!=="object"||value===null||Array.isArray(value))throw new Error("Invalid transform");
  const t=value as Record<string,unknown>;
  if(Object.keys(t).some(k=>!["scalePercent","offsetX","offsetY"].includes(k)))throw new Error("Invalid transform fields");
  if(typeof t.scalePercent!=="number"||!Number.isInteger(t.scalePercent)||t.scalePercent<25||t.scalePercent>200||typeof t.offsetX!=="number"||typeof t.offsetY!=="number"||![t.offsetX,t.offsetY].every(v=>Number.isInteger(v)&&Math.abs(v as number)<=768))throw new Error("Invalid transform");
  return {scalePercent:t.scalePercent,offsetX:t.offsetX,offsetY:t.offsetY};
}
export function scaleGeometry(width:number,height:number,bounds:Bounds,t:ScaleTransform) {
  if (![width,height,bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isInteger) || width<1 || height<1 || width>4096 || height>4096 || bounds.x<0 || bounds.y<0 || bounds.width<1 || bounds.height<1 || bounds.x+bounds.width>width || bounds.y+bounds.height>height) throw new Error("Invalid source bounds");
  parseScaleTransform(t);
  const ratio=SCALE_CANVAS/Math.max(width,height)*t.scalePercent/100;
  const dest={x:(SCALE_CANVAS-width*ratio)/2+t.offsetX,y:(SCALE_CANVAS-height*ratio)/2+t.offsetY,width:width*ratio,height:height*ratio};
  const ink={x:dest.x+bounds.x*ratio,y:dest.y+bounds.y*ratio,width:bounds.width*ratio,height:bounds.height*ratio};
  const margin=Math.min(ink.x,ink.y,SCALE_CANVAS-ink.x-ink.width,SCALE_CANVAS-ink.y-ink.height);
  return {dest,ink,margin,canExport:margin>=2,marginWarning:margin<MIN_MARGIN};
}
