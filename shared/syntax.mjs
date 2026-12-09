import { parse } from 'acorn';

export const sourceLimit = 250000;

export function validateSource(source) {
  if(typeof source!=='string' || source.length>sourceLimit) {
    return {kind:'syntax',message:'A JavaScript source of up to 250,000 characters is required'};
  }
  try {
    parse('(async () => {\n'+source+'\n})()', {ecmaVersion:'latest',locations:true});
    return null;
  } catch(error) {
    const lines=source.split(/\r\n|[\n\r\u2028\u2029]/);
    const line=Math.max(1,Math.min(lines.length,error.loc.line-1));
    const column=error.loc.line-1>lines.length?lines.at(-1).length+1:error.loc.column+1;
    return {kind:'syntax',message:error.message.replace(/\s+\(\d+:\d+\)$/,''),line,column};
  }
}

