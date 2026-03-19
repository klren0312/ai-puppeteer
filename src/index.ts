import 'dotenv/config';
import { BrowserConnection } from './browser/connection';
import { QianfanClient } from './ai/qianfan';
import { ActionExecutor } from './executor/action-executor';
import { HttpServer } from './server/http-server';
import {
  PuppeteerAIConfig,
  BrowserAction,
  ActionResult,
  ExecutionResult,
  AIResponse,
} from './types';

export * from './types';

/**
 * AI控制的Puppeteer浏览器自动化SDK
 */
export class PuppeteerAI {
  private browserConnection: BrowserConnection;
  private qianfanClient: QianfanClient;
  private config: PuppeteerAIConfig;
  private httpServer?: HttpServer;

  constructor(config: PuppeteerAIConfig) {
    this.config = config;
    this.browserConnection = new BrowserConnection(config.browser);
    this.qianfanClient = new QianfanClient(config.qianfan);
  }

  /**
   * 初始化连接
   */
  async init(): Promise<void> {
    await this.browserConnection.connect();
    console.log('PuppeteerAI initialized');
  }

  /**
   * 执行自然语言指令或结构化操作
   * @param input 自然语言字符串或操作数组
   * @param options 执行选项
   */
  async execute(
    input: string | BrowserAction[],
    options: { keepContext?: boolean } = {}
  ): Promise<ExecutionResult> {
    // 确保已连接
    if (!this.browserConnection.isConnected()) {
      await this.init();
    }

    let actions: BrowserAction[];

    // 如果是字符串，通过AI解析
    if (typeof input === 'string') {
      const pageContext = await this.getPageContext();
      const aiResponse = await this.qianfanClient.parseCommand(
        input,
        pageContext,
        options.keepContext
      );

      if (!aiResponse.success || !aiResponse.actions) {
        return {
          success: false,
          results: [{ success: false, error: aiResponse.error || 'Failed to parse command' }],
          totalActions: 0,
          executionTime: 0,
        };
      }

      actions = aiResponse.actions;
    } else {
      actions = input;
    }

    // 执行操作
    const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);
    return executor.executeActions(actions);
  }

  /**
   * 执行单个操作
   */
  async executeAction(action: BrowserAction): Promise<ActionResult> {
    if (!this.browserConnection.isConnected()) {
      await this.init();
    }

    const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);
    return executor.executeAction(action);
  }

  /**
   * 导航到URL
   */
  async navigate(url: string): Promise<ActionResult> {
    return this.executeAction({ type: 'navigate', url });
  }

  /**
   * 点击元素
   */
  async click(selector: string, timeout?: number): Promise<ActionResult> {
    return this.executeAction({ type: 'click', selector, timeout });
  }

  /**
   * 输入文本
   */
  async type(selector: string, text: string, delay?: number): Promise<ActionResult> {
    return this.executeAction({ type: 'type', selector, text, delay });
  }

  /**
   * 截图
   */
  async screenshot(selector?: string, fullPage?: boolean): Promise<ActionResult> {
    return this.executeAction({ type: 'screenshot', selector, fullPage });
  }

  /**
   * 获取文本
   */
  async getText(selector?: string): Promise<ActionResult> {
    return this.executeAction({ type: 'getText', selector });
  }

  /**
   * 等待元素
   */
  async wait(selector?: string, timeout?: number): Promise<ActionResult> {
    return this.executeAction({ type: 'wait', selector, timeout });
  }

  /**
   * 滚动页面
   */
  async scroll(direction: 'up' | 'down' | 'left' | 'right', distance?: number): Promise<ActionResult> {
    return this.executeAction({ type: 'scroll', direction, distance });
  }

  /**
   * 获取当前URL
   */
  async getUrl(): Promise<string> {
    const result = await this.executeAction({ type: 'getUrl' });
    return result.data?.url || '';
  }

  /**
   * 获取页面标题
   */
  async getTitle(): Promise<string> {
    const result = await this.executeAction({ type: 'getTitle' });
    return result.data?.title || '';
  }

  /**
   * 执行JavaScript
   */
  async evaluate(script: string): Promise<ActionResult> {
    return this.executeAction({ type: 'evaluate', script });
  }

  /**
   * 获取元素信息
   */
  async getElements(selector: string, limit?: number): Promise<ActionResult> {
    return this.executeAction({ type: 'getElements', selector, limit });
  }

  /**
   * 获取页面上下文
   */
  private async getPageContext(): Promise<string> {
    try {
      const page = await this.browserConnection.getPage();
      const url = page.url();

      if (url === 'about:blank') {
        return '当前页面为空白页';
      }

      const info = await page.evaluate(() => {
        const title = document.title;
        const url = window.location.href;
        const forms = document.querySelectorAll('form').length;
        const inputs = document.querySelectorAll('input, textarea, select').length;
        const buttons = document.querySelectorAll('button, input[type="submit"], input[type="button"]').length;
        const links = document.querySelectorAll('a[href]').length;

        return { title, url, forms, inputs, buttons, links };
      });

      return `当前页面: ${info.title}
URL: ${info.url}
表单数量: ${info.forms}
输入元素数量: ${info.inputs}
按钮数量: ${info.buttons}
链接数量: ${info.links}`;
    } catch {
      return '';
    }
  }

  /**
   * 清除AI对话上下文
   */
  clearContext(): void {
    this.qianfanClient.clearHistory();
  }

  /**
   * 获取浏览器连接实例
   */
  getBrowserConnection(): BrowserConnection {
    return this.browserConnection;
  }

  /**
   * 获取AI客户端实例
   */
  getQianfanClient(): QianfanClient {
    return this.qianfanClient;
  }

  /**
   * 断开连接
   */
  async disconnect(): Promise<void> {
    await this.browserConnection.disconnect();
    console.log('PuppeteerAI disconnected');
  }

  /**
   * 启动HTTP服务器
   */
  async startServer(port?: number): Promise<void> {
    this.httpServer = new HttpServer({
      ...this.config,
      server: { port: port || this.config.server?.port },
    });
    await this.httpServer.start();
  }

  /**
   * 停止HTTP服务器
   */
  async stopServer(): Promise<void> {
    if (this.httpServer) {
      await this.httpServer.stop();
    }
  }
}

// 默认导出
export default PuppeteerAI;

// 如果直接运行此文件，启动HTTP服务器
if (require.main === module) {
  (async () => {
    const config: PuppeteerAIConfig = {
      browser: {
        wsEndpoint: process.env.BROWSER_WS_ENDPOINT || 'ws://localhost:9222',
        defaultTimeout: 30000,
      },
      qianfan: {
        apiKey: process.env.QIANFAN_API_KEY || '',
      },
      server: {
        port: parseInt(process.env.SERVER_PORT || '3000', 10),
      },
    };

    if (!config.qianfan.apiKey) {
      console.error('Please set QIANFAN_API_KEY in .env file');
      process.exit(1);
    }

    const ai = new PuppeteerAI(config);
    await ai.startServer();
    console.log('PuppeteerAI Server started');
  })();
}
