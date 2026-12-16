import { FIELD_IDS, FIELD_OPTIONS, sanitizeModeInputs } from './form-model.js';
// 本地存储只保留输入和方案；不向服务端发送。
export const STORAGE_KEYS = Object.freeze({
  draft: 'zheli-draft-v2',
  saved: 'zheli-scenarios-v2',
  preference: 'zheli-remember-v2',
});
function parse(storage, key, fallback) {
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  if (raw.length > 200000) throw Error('record too large');
  return JSON.parse(raw);
}
export function readLocalState(storage, ruleVersion) {
  const result = {
    remember: true,
    fields: {},
    scenarios: [],
    warnings: [],
    draftPresent: false,
    modeInputs: {},
  };
  try {
    result.remember = storage.getItem(STORAGE_KEYS.preference) !== 'off';
  } catch {
    result.remember = false;
    result.warnings.push('storage');
    return result;
  }
  if (result.remember)
    try {
      const draft = parse(storage, STORAGE_KEYS.draft, null);
      if (draft !== null) {
        if (
          draft.version !== 2 ||
          !draft.fields ||
          typeof draft.fields !== 'object' ||
          Array.isArray(draft.fields)
        )
          throw Error('invalid draft');
        result.draftPresent = true;
        result.modeInputs = sanitizeModeInputs(draft.modeInputs);
        for (const id of FIELD_IDS) {
          const value = draft.fields[id];
          if (value === undefined) continue;
          if (
            typeof value !== 'string' ||
            value.length > 80 ||
            (FIELD_OPTIONS[id] && !FIELD_OPTIONS[id].includes(value))
          ) {
            result.warnings.push('draft-field');
            continue;
          }
          result.fields[id] = value;
        }
      }
    } catch {
      result.warnings.push('draft');
    }
  // 一个坏掉的草稿不能阻止独立的已保存方案恢复。
  try {
    const saved = parse(storage, STORAGE_KEYS.saved, []);
    if (!Array.isArray(saved)) throw Error('invalid scenarios');
    result.scenarios = saved
      .filter(
        (s) =>
          s?.ruleVersion === ruleVersion &&
          Number.isFinite(s.total) &&
          s.total >= 0 &&
          Number.isFinite(s.base) &&
          Number.isFinite(s.index) &&
          Number.isInteger(s.paidMonths) &&
          s.paidMonths >= 0 &&
          s.input &&
          typeof s.input === 'object'
      )
      .slice(0, 3);
    if (result.scenarios.length < saved.length) result.warnings.push('scenarios');
  } catch {
    result.warnings.push('scenarios');
  }
  return result;
}
