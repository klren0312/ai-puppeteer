import fetch from 'node-fetch';
import { QianfanConfig, BrowserAction, AIResponse } from '../types';
import { SYSTEM_PROMPT, buildUserMessage, parseAIResponse } from './prompt';

/**
 * 百度千帆AI客户端 (OpenAI兼容模式)
 */
export class QianfanClient {
  private config: QianfanConfig;
  private conversationHistory: Array<{ role: string; content: string }> = [];

  // 千帆API端点 (OpenAI兼容模式)
  private static readonly BASE_URL = 'https://qianfan.baidubce.com/v2/coding/chat/completions';

  constructor(config: QianfanConfig) {
    this.config = {
      model: 'qianfan-code-latest', // 默认使用ERNIE-4.0
      ...config,
    };
  }

  /**
   * 获取API URL
   */
  private getChatUrl(): string {
    return QianfanClient.BASE_URL;
  }

  /**
   * 发送消息并获取响应 (OpenAI兼容格式)
   */
  async chat(message: string, keepContext: boolean = false): Promise<string> {
    const url = this.getChatUrl();
    console.log(`[AI] 开始调用千帆API`);
    console.log(`[AI] URL: ${url}`);
    console.log(`[AI] 模型: ${this.config.model}`);
    console.log(`[AI] 消息长度: ${message.length} 字符`);

    // 构建消息列表
    const messages: Array<{ role: string; content: string }> = [];

    // 添加系统提示词
    messages.push({ role: 'user', content: SYSTEM_PROMPT });
    messages.push({ role: 'assistant', content: '好的，我已了解。请告诉我您需要执行的浏览器操作。' });

    // 如果保持上下文，添加历史消息
    if (keepContext && this.conversationHistory.length > 0) {
      messages.push(...this.conversationHistory);
      console.log(`[AI] 包含历史消息: ${this.conversationHistory.length} 条`);
    }

    // 添加当前消息
    messages.push({ role: 'user', content: message });

    // 构建请求体 (OpenAI格式)
    const requestBody = {
      model: this.config.model,
      messages,
      temperature: 0.7,
      top_p: 0.9,
    };

    console.log(`[AI] 发送请求...`);
    const startTime = Date.now();

    try {
      // 创建AbortController用于超时控制
      const controller = new AbortController();
      const timeout = setTimeout(() => {
        console.log(`[AI] 请求超时 (60秒), 中止请求`);
        controller.abort();
      }, 60000); // 60秒超时

      // 发送请求
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      const elapsed = Date.now() - startTime;
      console.log(`[AI] 收到响应, 耗时: ${elapsed}ms, 状态码: ${response.status}`);

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[AI] API错误响应: ${errorText}`);
        throw new Error(`Chat API error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      console.log(`[AI] 解析响应JSON...`);
      const data = await response.json() as {
        id?: string;
        object?: string;
        choices?: Array<{
          index: number;
          message: {
            role: string;
            content: string;
          };
          finish_reason: string;
        }>;
        result?: string; // 千帆原生格式也支持
        error_code?: number;
        error_msg?: string;
      };

      console.log(`[AI] 响应数据结构:`, {
        hasId: !!data.id,
        hasChoices: !!data.choices,
        choicesCount: data.choices?.length,
        hasResult: !!data.result,
        errorCode: data.error_code,
      });

      // 错误处理
      if (data.error_code) {
        console.error(`[AI] API返回错误: ${data.error_code} - ${data.error_msg}`);
        throw new Error(`Chat error: ${data.error_code} - ${data.error_msg}`);
      }

      // 提取响应内容 (兼容OpenAI格式和千帆原生格式)
      let content: string;
      if (data.choices && data.choices.length > 0) {
        content = data.choices[0].message.content;
        console.log(`[AI] 从choices提取内容, 长度: ${content.length}`);
      } else if (data.result) {
        content = data.result;
        console.log(`[AI] 从result提取内容, 长度: ${content.length}`);
      } else {
        console.error(`[AI] 响应格式无效:`, JSON.stringify(data).substring(0, 500));
        throw new Error('Invalid response format: no content found');
      }

      // 保存到历史
      if (keepContext) {
        this.conversationHistory.push(
          { role: 'user', content: message },
          { role: 'assistant', content }
        );

        // 限制历史长度
        if (this.conversationHistory.length > 20) {
          this.conversationHistory = this.conversationHistory.slice(-20);
        }
      }

      console.log(`[AI] 调用成功, 总耗时: ${Date.now() - startTime}ms`);
      return content;
    } catch (error) {
      const elapsed = Date.now() - startTime;
      console.error(`[AI] 调用失败, 耗时: ${elapsed}ms, 错误:`, error);
      throw error;
    }
  }

  /**
   * 将自然语言指令转换为浏览器操作
   */
  async parseCommand(command: string, context?: string, keepContext: boolean = false): Promise<AIResponse> {
    console.log(`[AI] parseCommand 开始`);
    console.log(`[AI] 命令: ${command.substring(0, 100)}...`);
    console.log(`[AI] 上下文长度: ${context?.length || 0}`);
    
    try {
      const message = buildUserMessage(command, context);
      console.log(`[AI] 构建消息完成, 长度: ${message.length}`);
      
      const response = await this.chat(message, keepContext);
      console.log(`[AI] 收到AI响应, 长度: ${response.length}`);
      console.log(`[AI] 响应前200字符: ${response.substring(0, 200)}`);

      const actions = parseAIResponse(response);
      console.log(`[AI] 解析得到 ${actions.length} 个操作`);

      return {
        success: true,
        actions,
        reasoning: response,
      };
    } catch (error) {
      console.error(`[AI] parseCommand 失败:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 清除对话历史
   */
  clearHistory(): void {
    this.conversationHistory = [];
  }

  /**
   * 设置模型
   */
  setModel(model: string): void {
    this.config.model = model;
  }
}
