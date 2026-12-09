import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const directory=process.argv[2]??'release';
const artifacts=['WidgetCraft-Setup-x64.exe','WidgetCraft-Portable-x64.zip','WidgetCraft-v1.0.0-source.zip'];
const lines=[];
for(const name of artifacts) {
  const hasher=createHash('sha256');
  for await(const chunk of createReadStream(join(directory,name)))hasher.update(chunk);
  lines.push(hasher.digest('hex')+'  '+name);
}
await writeFile(join(directory,'SHA256SUMS.txt'),lines.join('\n')+'\n');
console.log(lines.join('\n'));
