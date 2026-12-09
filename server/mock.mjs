import {brokerRequest} from './network.mjs';
export function requestWithMock(mock) {
  if(!mock?.enabled) return brokerRequest;
  try {
    const url=new URL(mock.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hash) throw new Error();
    const status=Number(mock.status);
    if(!Number.isInteger(status)||status<200||status>599||typeof mock.body!=='string'||mock.body.length>20000) throw new Error();
    const text=JSON.stringify(JSON.parse(mock.body));
    return (input,options)=>input.method?.toUpperCase()==='GET'&&new URL(input.url).href===url.href
      ? Promise.resolve({statusCode:status,headers:{'content-type':'application/json'},url:url.href,text,mock:true})
      : brokerRequest(input,options);
  } catch {
    throw Object.assign(new Error('Mock response needs a full HTTP URL, status 200–599 and valid JSON'),{status:400});
  }
}
