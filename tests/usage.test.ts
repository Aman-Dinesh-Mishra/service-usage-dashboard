import { describe, expect, it } from 'vitest';
import { buildDataset, summarize } from '../server/usage';
const sample=[
 {date:'2026-10-01',service:'payments-api',region:'ap-south-1',requests:100,errors:5,p95_ms:100,cost_usd:10},
 {date:'2026-10-01',service:'payments-api',region:'ap-south-1',requests:100,errors:5,p95_ms:100,cost_usd:10},
 {date:'2026-10-02',service:'Payments-API',region:'ap-south-1',requests:200,errors:10,p95_ms:null,cost_usd:-3},
] as const;
describe('usage processing',()=>{
 it('removes only identical duplicate records',()=>{const d=buildDataset([...sample]);expect(d.records).toHaveLength(3);expect(d.canonical).toHaveLength(2);expect(d.quality.duplicateCount).toBe(1)});
 it('compares duplicate fields independently of JSON property order',()=>{const reordered=Object.fromEntries(Object.entries(sample[0]).reverse());const d=buildDataset([sample[0],reordered]);expect(d.canonical).toHaveLength(1);expect(d.quality.duplicateCount).toBe(1)});
 it('deduplicates repeated variants even when another same-key row intervenes',()=>{const variant={...sample[0],requests:150};const d=buildDataset([sample[0],variant,sample[0]]);expect(d.canonical).toHaveLength(2);expect(d.quality.duplicateCount).toBe(1)});
 it('normalizes service names while retaining raw identity',()=>{const d=buildDataset([...sample]);expect(d.canonical[1].normalizedService).toBe('payments-api');expect(d.canonical[1].service).toBe('Payments-API')});
 it('excludes negative costs from operational cost',()=>{const d=buildDataset([...sample]);const s=summarize(d.canonical,'2026-10-01','2026-10-02',d);expect(s.kpis.cost).toBe(10);expect(d.quality.invalidCosts).toHaveLength(1)});
 it('sums currency values to exact cents',()=>{const rows=[{...sample[0],service:'one',cost_usd:0.1},{...sample[0],service:'two',cost_usd:0.2}];const d=buildDataset(rows);expect(summarize(d.canonical,'2026-10-01','2026-10-01',d).kpis.cost).toBe(0.3)});
 it('does not treat null latency as zero',()=>{const d=buildDataset([...sample]);const s=summarize(d.canonical,'2026-10-01','2026-10-02',d);expect(s.kpis.avgP95).toBe(100);expect(s.services[0].avgP95).toBe(100);expect(d.quality.missingLatency).toHaveLength(1)});
 it('uses weighted error rate from total errors and requests',()=>{const d=buildDataset([...sample]);const s=summarize(d.canonical,'2026-10-01','2026-10-02',d);expect(s.kpis.requests).toBe(300);expect(s.kpis.errors).toBe(15);expect(s.kpis.errorRate).toBe(5)});
 it('detects missing daily service observations',()=>{const d=buildDataset([...sample]);const s=summarize(d.canonical,'2026-10-01','2026-10-03',d);expect(s.trend.find(x=>x.date==='2026-10-03')?.requests).toBeNull();expect(s.quality.filteredMissingDaily).toContainEqual({service:'payments-api',date:'2026-10-03'})});
});
