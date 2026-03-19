import { z } from 'zod';

// ==================== 浏览器操作类型 ====================

/** 导航操作 */
export const NavigateActionSchema = z.object({
  type: z.literal('navigate'),
  url: z.string().url().describe('要导航到的URL'),
});

/** 点击操作 */
export const ClickActionSchema = z.object({
  type: z.literal('click'),
  selector: z.string().describe('CSS选择器'),
  timeout: z.number().optional().describe('超时时间(ms)'),
});

/** 输入操作 */
export const TypeActionSchema = z.object({
  type: z.literal('type'),
  selector: z.string().describe('CSS选择器'),
  text: z.string().describe('要输入的文本'),
  delay: z.number().optional().describe('输入延迟(ms)'),
});

/** 截图操作 */
export const ScreenshotActionSchema = z.object({
  type: z.literal('screenshot'),
  selector: z.string().optional().describe('可选的元素选择器，不填则截取整个页面'),
  fullPage: z.boolean().optional().describe('是否截取整个页面'),
});

/** 获取文本操作 */
export const GetTextActionSchema = z.object({
  type: z.literal('getText'),
  selector: z.string().optional().describe('CSS选择器，不填则获取整个页面文本'),
});

/** 获取元素属性 */
export const GetAttributeActionSchema = z.object({
  type: z.literal('getAttribute'),
  selector: z.string().describe('CSS选择器'),
  attribute: z.string().describe('属性名'),
});

/** 执行JavaScript */
export const EvaluateActionSchema = z.object({
  type: z.literal('evaluate'),
  script: z.string().describe('要执行的JavaScript代码'),
});

/** 等待元素 */
export const WaitActionSchema = z.object({
  type: z.literal('wait'),
  selector: z.string().optional().describe('CSS选择器'),
  timeout: z.number().optional().describe('超时时间(ms)'),
  waitFor: z.enum(['selector', 'navigation', 'timeout']).optional().describe('等待类型'),
});

/** 滚动操作 */
export const ScrollActionSchema = z.object({
  type: z.literal('scroll'),
  direction: z.enum(['up', 'down', 'left', 'right']).describe('滚动方向'),
  distance: z.number().optional().describe('滚动距离(px)'),
});

/** 后退操作 */
export const GoBackActionSchema = z.object({
  type: z.literal('goBack'),
});

/** 前进操作 */
export const GoForwardActionSchema = z.object({
  type: z.literal('goForward'),
});

/** 刷新操作 */
export const RefreshActionSchema = z.object({
  type: z.literal('refresh'),
});

/** 关闭页面 */
export const CloseActionSchema = z.object({
  type: z.literal('close'),
});

/** 选择下拉框 */
export const SelectActionSchema = z.object({
  type: z.literal('select'),
  selector: z.string().describe('CSS选择器'),
  value: z.string().describe('要选择的值'),
});

/** hover悬停 */
export const HoverActionSchema = z.object({
  type: z.literal('hover'),
  selector: z.string().describe('CSS选择器'),
});

/** 等待并点击 */
export const WaitAndClickActionSchema = z.object({
  type: z.literal('waitAndClick'),
  selector: z.string().describe('CSS选择器'),
  timeout: z.number().optional().describe('超时时间(ms)'),
});

/** 获取多个元素 */
export const GetElementsActionSchema = z.object({
  type: z.literal('getElements'),
  selector: z.string().describe('CSS选择器'),
  limit: z.number().optional().describe('最大数量'),
});

/** 获取页面URL */
export const GetUrlActionSchema = z.object({
  type: z.literal('getUrl'),
});

/** 获取页面标题 */
export const GetTitleActionSchema = z.object({
  type: z.literal('getTitle'),
});

/** 所有操作的联合类型 */
export const BrowserActionSchema = z.discriminatedUnion('type', [
  NavigateActionSchema,
  ClickActionSchema,
  TypeActionSchema,
  ScreenshotActionSchema,
  GetTextActionSchema,
  GetAttributeActionSchema,
  EvaluateActionSchema,
  WaitActionSchema,
  ScrollActionSchema,
  GoBackActionSchema,
  GoForwardActionSchema,
  RefreshActionSchema,
  CloseActionSchema,
  SelectActionSchema,
  HoverActionSchema,
  WaitAndClickActionSchema,
  GetElementsActionSchema,
  GetUrlActionSchema,
  GetTitleActionSchema,
]);

export type BrowserAction = z.infer<typeof BrowserActionSchema>;
export type NavigateAction = z.infer<typeof NavigateActionSchema>;
export type ClickAction = z.infer<typeof ClickActionSchema>;
export type TypeAction = z.infer<typeof TypeActionSchema>;
export type ScreenshotAction = z.infer<typeof ScreenshotActionSchema>;
export type GetTextAction = z.infer<typeof GetTextActionSchema>;
export type GetAttributeAction = z.infer<typeof GetAttributeActionSchema>;
export type EvaluateAction = z.infer<typeof EvaluateActionSchema>;
export type WaitAction = z.infer<typeof WaitActionSchema>;
export type ScrollAction = z.infer<typeof ScrollActionSchema>;
export type SelectAction = z.infer<typeof SelectActionSchema>;
export type HoverAction = z.infer<typeof HoverActionSchema>;

// ==================== 执行结果类型 ====================

export interface ActionResult {
  success: boolean;
  data?: any;
  error?: string;
}

export interface ExecutionResult {
  success: boolean;
  results: ActionResult[];
  totalActions: number;
  executionTime: number;
}

// ==================== 配置类型 ====================

export interface QianfanConfig {
  apiKey: string;  // API Key用于Bearer认证
  model?: string;  // 默认使用ernie-4.0-8k
}

export interface BrowserConfig {
  wsEndpoint: string;
  defaultTimeout?: number;
  defaultViewport?: {
    width: number;
    height: number;
  };
}

export interface PuppeteerAIConfig {
  browser: BrowserConfig;
  qianfan: QianfanConfig;
  server?: {
    port?: number;
  };
}

// ==================== AI响应类型 ====================

export interface AIResponse {
  success: boolean;
  actions?: BrowserAction[];
  reasoning?: string;
  error?: string;
}

// ==================== HTTP API 类型 ====================

export interface ExecuteRequest {
  /** 自然语言指令 */
  command?: string;
  /** 结构化操作数组 */
  actions?: BrowserAction[];
  /** 是否保持上下文 */
  keepContext?: boolean;
}

export interface ExecuteResponse {
  success: boolean;
  data?: any;
  results?: ActionResult[];
  error?: string;
  executionTime?: number;
  pageInfo?: {
    title: string;
    url: string;
  };
}

export interface ScreenshotResponse {
  success: boolean;
  image?: string;  // base64
  error?: string;
}
