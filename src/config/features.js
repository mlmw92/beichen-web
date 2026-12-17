// 功能开关：后端尚未实现的能力统一在这里关闭，隐藏前端入口，
// 避免页面请求落到不存在的 /api/v1/ai/* 或 /api/v1/analysis/* 接口而报错。
// 后端补齐接口后把对应开关改为 true 即可恢复入口。
export const AI_ASSISTANT_ENABLED = false
export const INTELLIGENCE_ENABLED = false
