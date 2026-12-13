import {monthIndex,retirementPlan,pension,project} from './engine.js';
// 本地存储只保留输入和方案；不向服务端发送。
export const STORAGE_KEYS=Object.freeze({draft:'zheli-draft-v2',saved:'zheli-scenarios-v2',preference:'zheli-remember-v2'});
export const FIELD_IDS=Object.freeze(['dataBasis','birth','category','years','extraMonths','balance','asOf','plannedRetirement','region','mode','base','index','reference','contribution','months','growth','interest','ageBirth','ageCategory','ageYears','ageExtraMonths','payType','payBase','payIndividual','payEmployer','strategy']);
const options={dataBasis:['records','example'],strategy:['','continuous','minimum','none'],category:['','male','female55','female50'],ageCategory:['','male','female55','female50'],region:['zhejiang','national'],mode:['projection','snapshot'],payType:['employee','flexible']};
function parse(storage,key,fallback){const raw=storage.getItem(key);if(raw===null)return fallback;if(raw.length>200000)throw Error('record too large');return JSON.parse(raw)}
export function readLocalState(storage,ruleVersion){
 const result={remember:true,fields:{},scenarios:[],warnings:[],draftPresent:false,modeInputs:{}};
 try{result.remember=storage.getItem(STORAGE_KEYS.preference)!=='off'}catch{result.remember=false;result.warnings.push('storage');return result}
 if(result.remember)try{
  const draft=parse(storage,STORAGE_KEYS.draft,null);
  if(draft!==null){
   if(draft.version!==2||!draft.fields||typeof draft.fields!=='object'||Array.isArray(draft.fields))throw Error('invalid draft');
   result.draftPresent=true;result.modeInputs=sanitizeModeInputs(draft.modeInputs);
   for(const id of FIELD_IDS){const value=draft.fields[id];if(value===undefined)continue;
    if(typeof value!=='string'||value.length>80||(options[id]&&!options[id].includes(value))){result.warnings.push('draft-field');continue}
    result.fields[id]=value;
   }
  }
 }catch{result.warnings.push('draft')}
 // 一个坏掉的草稿不能阻止独立的已保存方案恢复。
 try{
  const saved=parse(storage,STORAGE_KEYS.saved,[]);if(!Array.isArray(saved))throw Error('invalid scenarios');
  result.scenarios=saved.filter(s=>s?.ruleVersion===ruleVersion&&Number.isFinite(s.total)&&s.total>=0&&Number.isFinite(s.base)&&Number.isFinite(s.index)&&Number.isInteger(s.paidMonths)&&s.paidMonths>=0&&s.input&&typeof s.input==='object').slice(0,3);
  if(result.scenarios.length<saved.length)result.warnings.push('scenarios');
 }catch{result.warnings.push('scenarios')}
 return result;
}

const MODE_FIELDS=['years','extraMonths','balance'];
function modeValues(value){
 if(!value||typeof value!=='object')return null;
 const result={};for(const key of MODE_FIELDS){if(typeof value[key]!=='string'||value[key].length>80)return null;result[key]=value[key]}
 return result;
}
export function sanitizeModeInputs(value){
 const result={};for(const mode of ['projection','snapshot']){const clean=modeValues(value?.[mode]);if(clean)result[mode]=clean}return result;
}
export function switchModeInputs(cache,from,to,current){
 if(!['projection','snapshot'].includes(from)||!['projection','snapshot'].includes(to))throw Error('测算方式无效');
 const clean=modeValues(current);if(!clean)throw Error('测算输入无效');
 const next={...sanitizeModeInputs(cache),[from]:clean};
 return {cache:next,values:next[to]??{years:'',extraMonths:'0',balance:''}};
}

// 恢复原始输入而非展示结果；先用现有计算引擎验证，失败时不改当前表单。
export function scenarioToFields(scenario,ruleVersion,currentMonth){
 if(scenario?.ruleVersion!==ruleVersion||typeof scenario.direct!=='boolean'||!scenario.input||typeof scenario.input!=='object')throw Error('该方案版本或输入记录不完整，无法载入');
 const p=scenario.input,asOf=monthIndex(p.current),now=monthIndex(currentMonth),r=retirementPlan(p.birth,p.category,p.retireMonth);
 if(r.birth>now||asOf>now)throw Error('方案的出生或记录月份晚于当前月份');
 if(!Number.isInteger(p.paidMonths)||p.paidMonths<0||p.paidMonths>(scenario.direct?r.date:asOf)-r.birth)throw Error('方案累计缴费月份无效');
 if(scenario.direct)pension(p);else project(p);
 const region=options.region.includes(scenario.regionCode)?scenario.regionCode:scenario.region==='浙江省'?'zhejiang':'national';
 const fields={dataBasis:scenario.dataBasis==='records'?'records':'example',birth:p.birth,category:p.category,asOf:p.current,plannedRetirement:p.retireMonth??'',mode:scenario.direct?'snapshot':'projection',region,years:String(Math.floor(p.paidMonths/12)),extraMonths:String(p.paidMonths%12),balance:String(p.balance),base:String(p.base),index:String(p.index),months:String(p.months),strategy:p.strategy??'continuous'};
 if(!options.strategy.includes(fields.strategy))throw Error('方案缴费情景无效');
 for(const id of ['reference','contribution','growth','interest'])fields[id]=String(Number.isFinite(p[id])?p[id]:['growth','interest'].includes(id)?0:p.base);
 return fields;
}

// 只比较实际参与该方式计算的输入，避免隐藏参数造成虚假的差异。
export function comparisonDifferences(scenarios){
 if(scenarios.length<2)return [];
 const fields=[['测算方式',s=>s.direct],['出生年月',s=>s.input.birth],['人员类别',s=>s.input.category],['参保地区',s=>s.regionCode??(s.region==='浙江省'?'zhejiang':'national')],['退休月份',s=>{try{return retirementPlan(s.input.birth,s.input.category,s.input.retireMonth).date}catch{return null}}],['计发月数',s=>s.input.months],['输入计发基数',s=>s.input.base],['输入平均指数',s=>s.input.index]];
 if(scenarios.every(s=>!s.direct))fields.push(['记录月份',s=>s.input.current],['已缴年限',s=>s.input.paidMonths],['当前余额',s=>s.input.balance],['未来缴费情景',s=>s.input.strategy??'continuous'],['未来缴费基数',s=>s.input.contribution],['指数参考工资',s=>s.input.reference??s.input.base],['基数增长率',s=>s.input.growth],['账户利率',s=>s.input.interest]);
 else if(scenarios.every(s=>s.direct))fields.push(['退休累计年限',s=>s.input.paidMonths],['退休账户储存额',s=>s.input.balance]);
 return fields.filter(([,read])=>new Set(scenarios.map(read)).size>1).map(([label])=>label);
}

export function scenarioContext(s){
 if(s.direct)return ['给定退休参数，不推算未来缴费'];
 return ['记录截至：'+(s.input.current||'未记录')+' 月末','增长假设 '+(s.input.growth??'未记录')+'% · 账户利率 '+(s.input.interest??'未记录')+'%'];
}

export function missingPensionFields(fields){
 const labels={birth:'出生年月',category:'人员类别',years:'累计缴费年数',extraMonths:'零头月数',balance:'个人账户储存额',index:'平均缴费指数',base:'养老金计发基数',months:'计发月数'};
 if(fields.mode!=='snapshot'){labels.asOf='记录实际统计截至月份';labels.strategy='未来缴费安排';if(fields.strategy!=='none'){labels.contribution='下一缴费月基数';labels.reference='缴费指数参考工资'}}
 return Object.entries(labels).filter(([id])=>fields[id]===undefined||String(fields[id]).trim()==='').map(([,label])=>label);
}
