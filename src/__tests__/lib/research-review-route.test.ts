import {NextRequest} from 'next/server';
import {GET,POST} from '@/app/api/trading-lab/desk/route';
let mockUser:string|null='owner';
const mockInsert=jest.fn();
const mockRead=jest.fn();
jest.mock('@/lib/supabase/server',()=>({createClient:async()=>({auth:{getUser:async()=>({data:{user:mockUser?{id:mockUser}:null}})}})}));
jest.mock('@/lib/trading-lab/gold-service',()=>({headlines:async()=>[]}));
jest.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:(table:string)=>({
 select(){return this},eq(field:string,value:string){mockRead(table,field,value);return this},
 order(){return this},limit(){return {data:[]}},maybeSingle(){return {data:null}},insert:mockInsert
})})}));
const origin='https://example.test';
const post=(body:unknown,from=origin)=>POST(new NextRequest(origin+'/api/trading-lab/desk',{method:'POST',headers:{origin:from},body:JSON.stringify(body)}));
test('private review blocks anonymous, cross-site, forged snapshots and stale hypotheses',async()=>{
 mockUser=null;
 expect((await GET()).status).toBe(401);
 expect((await post({})).status).toBe(401);
 mockUser='owner';
 expect((await post({},'https://other.test')).status).toBe(403);
 const {fingerprint}=await (await GET()).json();
 const body={fingerprint,reviewId:'de9d25e1-a242-4db1-b767-eec21e019b05',previous:null,
 reflection:{decision:'Wait',thesis:'Evidence missing',against:'Other sources',invalidate:'Current feed',reviewOn:'2026-12-18'}};
 expect((await post({...body,user_id:'other'})).status).toBe(400);
 expect((await post({...body,fingerprint:'f'.repeat(64)})).status).toBe(409);
 expect((await post({...body,reflection:{...body.reflection,decision:'Demo hypothesis'}})).status).toBe(422);
 expect(mockInsert).not.toHaveBeenCalled();
 mockInsert.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({error:{code:'23505'}});
 expect((await post(body)).status).toBe(200);
 expect(mockInsert.mock.calls[0][0].user_id).toBe('owner');
 expect(mockInsert.mock.calls[0][0].evidence.readings).toEqual([]);
 expect(mockRead).toHaveBeenCalledWith('trading_desk_reviews','user_id','owner');
 expect((await post(body)).status).toBe(409);
});
