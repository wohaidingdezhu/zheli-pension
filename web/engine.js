// 月份是退休年龄计算的最小单位；金额保留到输出时再四舍五入。
export function monthIndex(value) {
 if(!/^\d{4}-\d{2}$/.test(value)) throw Error('请选择有效的出生年月');
 const [y,m]=value.split('-').map(Number);
 if(y<1900||m<1||m>12) throw Error('出生年月超出支持范围');
 return y*12+m-1;
}
export function monthText(n){return Math.floor(n/12)+'年'+(n%12+1)+'月'}
export function ageText(n){return Math.floor(n/12)+'岁'+(n%12?' '+n%12+'个月':'')}
export function minimumYears(year){return 15+Math.max(0,Math.min(10,year-2029))*.5}
export function retirement(birth,category){
 const b=monthIndex(birth), base=({male:60,female55:55,female50:50})[category];
 if(!base)throw Error('请选择人员类别');
 const offset=b+base*12-2025*12;
 const delay=Math.max(0,Math.min(base===50?60:36,Math.floor(offset/(base===50?2:4))+1));
 const age=base*12+delay, date=b+age;
 return {birth:b,age,date,delay,base,minimum:minimumYears(Math.floor(date/12)),early:Math.max(b+base*12,date-36),late:date+36};
}
export const MONTHS={40:233,41:230,42:226,43:223,44:220,45:216,46:212,47:208,48:204,49:199,50:195,51:190,52:185,53:180,54:175,55:170,56:164,57:158,58:152,59:145,60:139,61:132,62:125,63:117,64:109,65:101,66:93,67:84,68:75,69:65,70:56};
export function pension(p){
 for(const [k,min,max] of [['base',1,100000],['index',.01,10],['years',0,60],['balance',0,100000000],['months',1,300]])if(!Number.isFinite(p[k])||p[k]<min||p[k]>max)throw Error('请检查计发基数、年限、指数、余额和计发月数的取值');
 const basic=p.base*(1+p.index)/2*p.years*.01, personal=p.balance/p.months;
 return {basic,personal,total:basic+personal};
}
export function project(p){
 const r=retirement(p.birth,p.category),now=monthIndex(p.current),remaining=Math.max(0,r.date-now);
 if(r.birth>now)throw Error('出生年月不能晚于当前月份');
 if(p.years*12>now-r.birth-16*12)throw Error('已缴年限超过从16岁开始累计的可用年限，请核对');
 let balance=p.balance,contribution=p.contribution,base=p.base;
 const rows=[];
 for(let m=0;m<remaining;m++){
 balance=balance*Math.pow(1+p.interest/100,1/12)+contribution*.08;
 contribution*=Math.pow(1+p.growth/100,1/12);base*=Math.pow(1+p.growth/100,1/12);
 if((m+1)%12===0||m+1===remaining)rows.push({date:monthText(now+m+1),balance,years:p.years+(m+1)/12});
 }
 const years=p.years+remaining/12,months=p.months;
 return {...pension({base,index:p.index,years,balance,months}),retirement:r,years,balance,base,remaining,rows,eligible:years>=r.minimum,gap:Math.max(0,r.minimum-years)};
}
export function payment(base,individual,employer){
 if(![base,individual,employer].every(Number.isFinite)||base<1||base>1000000||individual<0||employer<0||individual>100||employer>100)throw Error('请填写有效的缴费基数和比例');
 return {individual:base*individual/100,employer:base*employer/100,total:base*(individual+employer)/100};
}
