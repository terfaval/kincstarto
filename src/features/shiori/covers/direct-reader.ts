import "server-only";
import {open} from "node:fs/promises";
import {DIRECT_MAGIC,DIRECT_MAX_JSON,DIRECT_MAX_FILE,DIRECT_MAX_TOTAL,DIRECT_NAME} from "./direct-transport.ts";
export async function openDirectPayload(path:string) {
  const file=await open(path,"r");
  try {
    const {size}=await file.stat();
    if(size<16||size>DIRECT_MAX_TOTAL) throw new Error("Invalid direct payload size");
    async function readAt(pos:number,length:number) {
      if(!Number.isSafeInteger(length)||length<1||pos+length>size) throw new Error("Truncated direct payload");
      const b=Buffer.alloc(length);let done=0;
      while(done<length) {const part=await file.read(b,done,length-done,pos+done);if(!part.bytesRead) throw new Error("Truncated direct payload");done+=part.bytesRead;}
      return b;
    }
    if((await readAt(0,8)).toString("ascii")!==DIRECT_MAGIC) {await file.close();return null;}
    const manifestLength=(await readAt(8,4)).readUInt32LE(0);
    if(manifestLength<1||manifestLength>DIRECT_MAX_JSON) throw new Error("Invalid direct JSON size");
    let cursor=12+manifestLength;
    const count=(await readAt(cursor,4)).readUInt32LE(0);cursor+=4;
    if(count>12) throw new Error("Too many direct PNGs");
    const entries=new Map<string,{pos:number;length:number}>([["result.json",{pos:12,length:manifestLength}]]);
    for(let i=0;i<count;i++) {
      const name=(await readAt(cursor,8)).toString("latin1");cursor+=8;
      const length=(await readAt(cursor,4)).readUInt32LE(0);cursor+=4;
      if(!DIRECT_NAME.test(name)||entries.has(`covers/${name}`)||length<1||length>DIRECT_MAX_FILE||cursor+length>size) throw new Error("Invalid direct PNG entry");
      entries.set(`covers/${name}`,{pos:cursor,length});cursor+=length;
    }
    if(cursor!==size) throw new Error("Trailing direct payload bytes");
    return {files:new Set(entries.keys()),async read(name:string){const entry=entries.get(name);if(!entry) throw new Error(`Missing direct entry: ${name}`);return readAt(entry.pos,entry.length);},close(){return file.close();}};
  } catch(error) {await file.close();throw error;}
}
