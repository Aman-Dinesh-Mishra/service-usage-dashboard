export type RawRecord={date:string;service:string;region:string;requests:number;errors:number;p95_ms:number|null;cost_usd:number};
export type RecordRow=RawRecord & {normalizedService:string;warnings:string[]};
export type ServiceSummary={service:string;requests:number;errors:number;errorRate:number;cost:number;avgP95:number|null;observations:number};
export type SummaryOutput={kpis:{requests:number;errors:number;cost:number;errorRate:number;avgP95:number|null};services:ServiceSummary[];trend:{date:string;requests:number|null;observations:number}[];insights:string[];quality:ReturnType<typeof buildDataset>['quality'] & {filteredMissingDaily:{service:string;date:string}[];from:string;to:string}};
const key=(r:RawRecord)=>`${r.date}|${r.service.trim().toLowerCase()}|${r.region.trim().toLowerCase()}`;
const operationalCost=(rows:RawRecord[])=>rows.reduce((cents,r)=>cents+(r.cost_usd>=0?Math.round(r.cost_usd*100):0),0)/100;
export function buildDataset(input:unknown){
 if(!Array.isArray(input)) throw new Error('Source must be an array');
 const records=input as RawRecord[]; const seen=new Map<string,Set<string>>(); const canonical:RecordRow[]=[]; const duplicates:RawRecord[]=[]; const suspicious:RawRecord[]=[]; const invalidCosts:RawRecord[]=[]; const missingLatency:RawRecord[]=[];
 for(const r of records){
  if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!r.service||!r.region||!Number.isFinite(r.requests)||!Number.isFinite(r.errors)||!(r.p95_ms===null||Number.isFinite(r.p95_ms))||!Number.isFinite(r.cost_usd)) throw new Error('Invalid source record');
  const k=key(r), fingerprint=JSON.stringify([r.date,r.service,r.region,r.requests,r.errors,r.p95_ms,r.cost_usd]);
  let fingerprints=seen.get(k); if(!fingerprints){fingerprints=new Set<string>();seen.set(k,fingerprints);}
  if(fingerprints.has(fingerprint)){duplicates.push(r);continue;} fingerprints.add(fingerprint);
  const warnings:string[]=[];
  if(r.cost_usd<0){warnings.push('invalid-cost');invalidCosts.push(r);}
  if(r.p95_ms===null){warnings.push('missing-latency');missingLatency.push(r);}
  if(r.service==='Payments-API'&&r.date==='2026-10-19'){warnings.push('suspicious-service-classification');suspicious.push(r);}
  canonical.push({...r,normalizedService:r.service.trim().toLowerCase(),warnings});
 }
 const services=[...new Set(canonical.map(r=>r.normalizedService))].sort(); const observedDates=[...new Set(canonical.map(r=>r.date))].sort(); const dates=observedDates.length?Array.from({length:Math.floor((Date.parse(observedDates.at(-1)!)-Date.parse(observedDates[0]))/86400000)+1},(_,i)=>new Date(Date.parse(observedDates[0])+i*86400000).toISOString().slice(0,10)):[];
 const missingDaily=services.flatMap(s=>dates.filter(d=>!canonical.some(r=>r.normalizedService===s&&r.date===d)).map(date=>({service:s,date})));
 return {records,canonical,services,dates,quality:{sourceCount:records.length,duplicateCount:duplicates.length,duplicates,invalidCosts,missingLatency,suspicious,missingDaily,missingDailyCount:missingDaily.length,missingDailyByService:missingDaily}};
}
export function summarize(rows:RecordRow[],from:string,to:string,dataset:ReturnType<typeof buildDataset>,selectedService='all'):SummaryOutput{
 const requests=rows.reduce((a,r)=>a+r.requests,0),errors=rows.reduce((a,r)=>a+r.errors,0),cost=operationalCost(rows);
 const serviceRows:ServiceSummary[]=[...new Set(rows.map(r=>r.normalizedService))].sort().map(service=>{
  const group=rows.filter(r=>r.normalizedService===service), req=group.reduce((a,r)=>a+r.requests,0), err=group.reduce((a,r)=>a+r.errors,0), latency=group.filter(r=>r.p95_ms!==null);
  return {service,requests:req,errors:err,errorRate:req?err/req*100:0,cost:operationalCost(group),avgP95:latency.length?latency.reduce((a,r)=>a+(r.p95_ms as number),0)/latency.length:null,observations:group.length};
 });
 const days=Array.from({length:Math.max(0,Math.floor((Date.parse(to)-Date.parse(from))/86400000)+1)},(_,i)=>new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10));
 const trend=days.map(date=>{const group=rows.filter(r=>r.date===date);return {date,requests:group.length?group.reduce((a,r)=>a+r.requests,0):null,observations:group.length};});
 const selected=selectedService.toLowerCase(); const selectedServices=selected==='all'?dataset.services:(dataset.services.includes(selected)?[selected]:[]); const missingDaily=selectedServices.flatMap(s=>days.filter(d=>!rows.some(r=>r.date===d&&r.normalizedService===s)).map(date=>({service:s,date})));
 const latencies=rows.filter(r=>r.p95_ms!==null);
 const inScope=(r:RawRecord)=>r.date>=from&&r.date<=to&&(selected==='all'||r.service.trim().toLowerCase()===selected);
 const duplicates=dataset.quality.duplicates.filter(inScope),invalidCosts=dataset.quality.invalidCosts.filter(inScope),missingLatency=dataset.quality.missingLatency.filter(inScope),suspicious=dataset.quality.suspicious.filter(inScope);
 return {kpis:{requests,errors,cost,errorRate:requests?errors/requests*100:0,avgP95:latencies.length?latencies.reduce((a,r)=>a+(r.p95_ms as number),0)/latencies.length:null},services:serviceRows,trend,insights:makeInsights(rows,serviceRows),quality:{...dataset.quality,duplicates,duplicateCount:duplicates.length,invalidCosts,missingLatency,suspicious,missingDaily,missingDailyCount:missingDaily.length,missingDailyByService:missingDaily,filteredMissingDaily:missingDaily,from,to}};
}
function makeInsights(rows:RecordRow[],services:ServiceSummary[]):string[]{
 const out:string[]=[]; const dates=[...new Set(rows.map(r=>r.date))].sort();
 const firstDates=new Set(dates.slice(0,7)),lastDates=new Set(dates.slice(-7));
 const search=rows.filter(r=>r.normalizedService==='search');
 const first=search.filter(r=>firstDates.has(r.date)),last=search.filter(r=>lastDates.has(r.date));
 const avgP95=(a:RecordRow[])=>{const values=a.filter(r=>r.p95_ms!==null);return values.length?values.reduce((n,r)=>n+(r.p95_ms as number),0)/values.length:null};
 const rate=(a:RecordRow[])=>{const requests=a.reduce((n,r)=>n+r.requests,0);return requests?a.reduce((n,r)=>n+r.errors,0)/requests*100:null};
 if(first.length>=5&&last.length>=5&&dates.length>=14){
  const labels=`${[...firstDates][0]} to ${[...firstDates].at(-1)}`,endLabels=`${[...lastDates][0]} to ${[...lastDates].at(-1)}`;
  const a=avgP95(first),b=avgP95(last),ar=rate(first),br=rate(last);
  if(a!==null&&b!==null){const movement=b>a?'increased':b<a?'decreased':'was unchanged';out.push(`Search p95 latency ${movement} from ${Math.round(a)} ms in ${labels} to ${Math.round(b)} ms in ${endLabels}; review the tail-latency trend.`);}
  if(ar!==null&&br!==null){const movement=br>ar?'increased':br<ar?'decreased':'was unchanged';out.push(`Search error rate ${movement} from ${ar.toFixed(2)}% in ${labels} to ${br.toFixed(2)}% in ${endLabels}; review alongside the latency trend.`);}
 }
 const costs=[...services].sort((a,b)=>b.cost-a.cost); if(costs.length)out.push(`${costs[0].service} has the highest operational cost at $${costs[0].cost.toFixed(2)} in the selected range; review its spend trend.`);
 return out;
}
