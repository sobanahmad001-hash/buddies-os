import {context,evaluate,experiment,valid,periods,durations,type Frames} from "@/lib/trading-lab/gold";
const now=1800000000;
function fixture(){
 const f={} as Frames;
 for(const k of periods)f[k]=Array.from({length:50},(_,i)=>({time:now-(50-i)*durations[k],open:100+i,close:101+i,high:102+i,low:99+i,volume:30}));
 Object.assign(f.M15.at(-1)!,{low:120,close:134,high:151});
 return f;
}
test('only closed, fresh frames qualify',()=>{
 const f=fixture();expect(valid(f,now)).toBe(true);expect(valid(f,now+300)).toBe(false);
 expect(context(f.D1).bias).toBe('Rising');expect(experiment(f.M5)[0].average).toBeNull();
});
test('one confirmation per setup, cancellation wins',()=>{
 const f=fixture();expect(evaluate(f)[0].phase).toBe('Developing');
 const b={time:now,open:150,high:155,close:154,low:145,volume:20};
 f.M5.push(b);expect(evaluate(f)[0].phase).toBe('Confirmed');
 f.M5.push({...b,time:now+300});expect(evaluate(f)).toHaveLength(0);
 f.M5.pop();b.low=119;expect(evaluate(f)).toHaveLength(0);
});
