import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
import ipaddr from 'ipaddr.js';
import QRCode from 'qrcode';

export const adapters = () => Object.entries(networkInterfaces()).flatMap(([name,items]) =>
  items.filter(item=>item.family==='IPv4' && !item.internal && ipaddr.parse(item.address).range()==='private')
    .map(item=>({name,address:item.address,netmask:item.netmask})))
  .sort((a,b)=>Number(/virtual|wsl|hyper-v|tun|tap|vpn/i.test(a.name))-Number(/virtual|wsl|hyper-v|tun|tap|vpn/i.test(b.name)));

const active = new Map();
const ttl = 5 * 60 * 1000;
const unavailable = message => Object.assign(new Error(message),{status:400});

export async function makeTransfer({name,source,address}) {
  const options = adapters();
  const adapter = (address ? options.find(item=>item.address===address) : options[0]);
  if (!adapter) throw unavailable('Connect this PC and your iPhone to the same private Wi-Fi network');
  if (active.size >= 8) throw unavailable('Too many active links. Revoke a link or wait for it to expire');
  const token = randomBytes(24).toString('base64url');
  const expires = Date.now()+ttl;
  const disposition = "attachment; filename=\"widget.js\"; filename*=UTF-8''"+encodeURIComponent(name.toWellFormed()).replace(/'/g,'%27');
  let timer;
  let used = false;
  function close() { active.delete(token);clearTimeout(timer);server.close(); }
  const subnet = ipaddr.parse(adapter.address);
  const mask = ipaddr.IPv4.prefixLengthFromSubnetMask?.(adapter.netmask) ?? ipaddr.parse(adapter.netmask).prefixLengthFromSubnetMask();
  const server = createServer({requestTimeout:5000,headersTimeout:5000},(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Connection','close');
    res.setHeader('X-Content-Type-Options','nosniff');
    const remote = req.socket.remoteAddress;
    if (Date.now()>=expires || !active.has(token) || req.url!=='/download/'+token ||
        !['GET','HEAD'].includes(req.method) || !remote || !ipaddr.process(remote).match(subnet,mask)) {
      res.writeHead(404).end('Link unavailable');
      return;
    }
    if (used) { res.writeHead(410).end('This link has already been used'); return; }
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Disposition',disposition);
    res.setHeader('Content-Length',Buffer.byteLength(source,'utf8'));
    if (req.method==='HEAD') { res.end(); return; }
    used = true;
    res.end(source);
    clearTimeout(timer);
    timer = setTimeout(close,Math.min(15000,Math.max(0,expires-Date.now())));
    timer.unref();
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,adapter.address,()=>{server.removeListener('error',reject);resolve();});
  });
  active.set(token,close);
  timer = setTimeout(close,ttl);
  timer.unref();
  const url = 'http://'+adapter.address+':'+server.address().port+'/download/'+token;
  try { return {token,url,expires,qr:await QRCode.toDataURL(url,{width:260,margin:2})}; }
  catch (error) { close();throw error; }
}
export function revokeTransfer(token) { active.get(token)?.(); }
