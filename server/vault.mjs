import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export function makeVault(directory,systemVault) {
  function localKey(create) {
    const path=join(directory,'.vault-key');
    if(create) {
      try {writeFileSync(path,randomBytes(32),{mode:0o600,flag:'wx'});}
      catch(error) {if(error.code!=='EEXIST') throw error;}
    }
    const key=readFileSync(path);
    if(key.length!==32) throw new Error('The local credential store is damaged');
    return key;
  }
  return {
    seal(context,value) {
      const plain=JSON.stringify(value);
      if(systemVault) return 'system:'+systemVault.encrypt(JSON.stringify({context,value}));
      const nonce=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',localKey(true),nonce);
      cipher.setAAD(Buffer.from(context));
      const encrypted=Buffer.concat([cipher.update(plain,'utf8'),cipher.final()]);
      return 'local:'+Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64');
    },
    open(context,sealed) {
      try {
        if(sealed.startsWith('system:')) {
          if(!systemVault) throw new Error('Windows vault is unavailable');
          const opened=JSON.parse(systemVault.decrypt(sealed.slice(7)));
          if(opened.context!==context) throw new Error('Vault context mismatch');
          return opened.value;
        }
        if(!sealed.startsWith('local:')) throw new Error('Unknown vault format');
        const data=Buffer.from(sealed.slice(6),'base64');
        const decipher=createDecipheriv('aes-256-gcm',localKey(false),data.subarray(0,12));
        decipher.setAAD(Buffer.from(context));
        decipher.setAuthTag(data.subarray(12,28));
        return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'));
      } catch {
        throw Object.assign(new Error('Credentials are unavailable. Open this project with its original user profile and vault.'),{status:409});
      }
    }
  };
}
