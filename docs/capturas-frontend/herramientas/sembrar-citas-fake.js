'use strict';

/**
 * sembrar-citas-fake.js — crea citas de ejemplo del personal en la API SIMULADA (puerto 3100), con las mascotas del cliente demo.
 * Las fechas de `plan` están escritas para la semana del 30-11 al 6-12-2026: cámbialas por fechas FUTURAS (la API rechaza las pasadas).
 * Cancelar o iniciar una cita desde aquí falla (VALIDATION_ERROR / ROL_NO_PERMITIDO): no se investigó; no afecta a las capturas.
 */

const A='http://localhost:3100/api';
async function j(r,{m='GET',t,b}={}){const x=await fetch(A+r,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});const y=await x.json();return{ok:y.success,data:y.data,err:y.error,msg:y.message};}
const L=d=>Array.isArray(d)?d:(d&&(d.items||d.data))||[];
const login=async e=>(await j('/auth/login',{m:'POST',b:{email:e,password:'Demo1234'}})).data;
(async()=>{
const admin=await login('admin.patitas@vetsaas.test'), cli=await login('cliente@vetsaas.test');
const vets=L((await j('/veterinarios',{t:admin.token})).data), sv=L((await j('/servicios',{t:admin.token})).data);
const masc=L((await j('/mascotas',{t:cli.token})).data);
console.log('mascotas cliente',masc.length);
const plan=[['2026-12-01T09:00:00-05:00',0,2],['2026-12-01T10:30:00-05:00',1,0],['2026-12-01T16:00:00-05:00',0,1],['2026-12-02T08:30:00-05:00',1,3],['2026-12-02T11:00:00-05:00',0,0],['2026-12-03T09:30:00-05:00',1,4],['2026-12-03T15:30:00-05:00',0,5],['2026-12-04T10:00:00-05:00',1,2],['2026-12-05T09:30:00-05:00',0,1]];
let n=0,ids=[];
for(const [fh,iv,is] of plan){const r=await j('/citas',{m:'POST',t:admin.token,b:{veterinarioId:vets[iv%vets.length].id,mascotaId:masc[n%masc.length].id,servicioId:sv[is%sv.length].id,fechaHora:fh,motivo:'Control general'}});n++;if(r.ok)ids.push(r.data.id);else console.log('cita',r.err&&r.err.code,r.msg);}
console.log('citas',ids.length);
if(ids[0]){const r=await j('/citas/'+ids[0]+'/estado',{m:'PATCH',t:admin.token,b:{estado:'CANCELADA',motivo:'El cliente avisó que no podrá asistir'}});console.log('cancelar',r.ok,r.err&&r.err.code);}
if(ids[1]){const r=await j('/citas/'+ids[1]+'/estado',{m:'PATCH',t:admin.token,b:{estado:'EN_CURSO'}});console.log('en curso',r.ok,r.err&&r.err.code);}
})();
