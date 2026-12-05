// 本地存储只保留输入和方案；不参与养老金计算，也不向服务端发送。
export const STORAGE_KEYS=Object.freeze({draft:'zheli-draft-v2',saved:'zheli-scenarios-v2',preference:'zheli-remember-v2'});
export const FIELD_IDS=Object.freeze(['birth','category','years','extraMonths','balance','asOf','plannedRetirement','region','mode','base','index','reference','contribution','months','growth','interest','ageBirth','ageCategory','ageYears','ageExtraMonths','payType','payBase','payIndividual','payEmployer','strategy']);
const options={strategy:['continuous','minimum'],category:['male','female55','female50'],ageCategory:['male','female55','female50'],region:['zhejiang','national'],mode:['projection','snapshot'],payType:['employee','flexible']};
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
