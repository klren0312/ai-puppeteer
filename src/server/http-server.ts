import express, { Request, Response, NextFunction } from 'express';
import { BrowserConnection } from '../browser/connection';
import { QianfanClient } from '../ai/qianfan';
import { ActionExecutor } from '../executor/action-executor';
import { PuppeteerAIConfig, ExecuteRequest, ExecuteResponse, BrowserAction, BrowserActionSchema, ActionResult } from '../types';
import { ProgressManager, ProgressEvent } from '../progress';

export class HttpServer {
  private app = express();
  private browserConnection: BrowserConnection;
  private qianfanClient: QianfanClient;
  private config: PuppeteerAIConfig;
  private server?: ReturnType<typeof this.app.listen>;
  private progressManager: ProgressManager;

  constructor(config: PuppeteerAIConfig) {
    this.config = config;
    this.browserConnection = new BrowserConnection(config.browser);
    this.qianfanClient = new QianfanClient(config.qianfan);
    this.progressManager = ProgressManager.getInstance();

    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * 配置中间件
   */
  private setupMiddleware(): void {
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));

    // CORS支持
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
      }
      next();
    });

    // 请求日志
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
      next();
    });
  }

  /**
   * 配置路由
   */
  private setupRoutes(): void {
    // 健康检查
    this.app.get('/health', (req: Request, res: Response) => {
      res.json({
        status: 'ok',
        browser: {
          connected: this.browserConnection.isConnected(),
        },
        timestamp: new Date().toISOString(),
      });
    });

    // 执行操作
    this.app.post('/api/execute', this.handleExecute.bind(this));

    // 自动化执行 - 访问网站并获取页面内容让AI决策
    this.app.post('/api/auto', this.handleAutoExecute.bind(this));

    // 导航并获取页面内容
    this.app.post('/api/navigate', this.handleNavigate.bind(this));

    // 获取当前页面HTML
    this.app.get('/api/html', this.handleGetHtml.bind(this));

    // 截图
    this.app.get('/api/screenshot', this.handleScreenshot.bind(this));

    // 获取页面信息
    this.app.get('/api/page/info', this.handlePageInfo.bind(this));

    // 清除AI上下文
    this.app.post('/api/clear-context', this.handleClearContext.bind(this));

    // 断开并重连浏览器
    this.app.post('/api/browser/reconnect', this.handleReconnect.bind(this));

    // SSE进度端点
    this.app.get('/api/progress/:requestId', this.handleProgressSSE.bind(this));

    // 获取活跃请求列表
    this.app.get('/api/progress', this.handleActiveRequests.bind(this));

    // 错误处理
    this.app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
      console.error('Error:', err);
      res.status(500).json({
        success: false,
        error: err.message,
      });
    });
  }

  /**
   * 处理执行请求（支持流式进度）
   */
  private async handleExecute(req: Request, res: Response): Promise<void> {
    // 检查是否需要流式响应
    const streaming = req.headers.accept === 'text/event-stream';
    
    try {
      const { command, actions, keepContext } = req.body as ExecuteRequest;

      // 验证请求
      if (!command && (!actions || actions.length === 0)) {
        res.status(400).json({
          success: false,
          error: 'Either command or actions must be provided',
        } as ExecuteResponse);
        return;
      }

      // 如果是流式响应，设置SSE headers
      if (streaming) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        });
      }

      // 发送进度的辅助函数
      const sendProgress = (data: any) => {
        if (streaming) {
          res.write(`data: ${JSON.stringify(data)}\n\n`);
        }
        console.log(`[进度] ${data.type}: ${data.message}`);
      };

      sendProgress({ type: 'start', message: '开始处理请求' });

      let parsedActions: BrowserAction[] = [];

      // 如果是自然语言命令，通过AI解析
      if (command) {
        sendProgress({ type: 'step', message: '正在获取页面信息...' });
        
        // 获取页面上下文（包含HTML源代码）帮助AI理解
        const includeHtml = req.body.includeHtml !== false; // 默认包含HTML
        console.log(`[Server] 开始获取页面上下文, includeHtml: ${includeHtml}`);
        const contextStartTime = Date.now();
        
        const pageContext = await this.getPageContext(includeHtml);
        
        console.log(`[Server] 获取页面上下文完成, 耗时: ${Date.now() - contextStartTime}ms, 长度: ${pageContext.length} 字符`);
        
        sendProgress({ type: 'step', message: '正在调用AI解析命令...' });
        console.log(`[Server] 开始调用AI解析命令...`);
        const aiStartTime = Date.now();
        
        const aiResponse = await this.qianfanClient.parseCommand(command, pageContext, keepContext);
        
        console.log(`[Server] AI调用完成, 耗时: ${Date.now() - aiStartTime}ms, 成功: ${aiResponse.success}`);

        if (!aiResponse.success || !aiResponse.actions) {
          sendProgress({ type: 'error', message: `AI解析失败: ${aiResponse.error}` });
          if (streaming) {
            res.write(`data: ${JSON.stringify({ type: 'result', success: false, error: aiResponse.error || 'Failed to parse command' })}\n\n`);
            res.end();
          } else {
            res.json({ success: false, error: aiResponse.error || 'Failed to parse command' });
          }
          return;
        }

        parsedActions = aiResponse.actions;
        console.log('AI parsed actions:', JSON.stringify(parsedActions, null, 2));
        sendProgress({ type: 'step', message: `AI解析完成，将执行 ${parsedActions.length} 个操作` });
      } else {
        // 验证传入的actions
        for (const action of actions!) {
          const validated = BrowserActionSchema.safeParse(action);
          if (!validated.success) {
            sendProgress({ type: 'error', message: `操作验证失败: ${validated.error.message}` });
            if (streaming) {
              res.write(`data: ${JSON.stringify({ type: 'result', success: false, error: `Invalid action: ${validated.error.message}` })}\n\n`);
              res.end();
            } else {
              res.status(400).json({ success: false, error: `Invalid action: ${validated.error.message}` });
            }
            return;
          }
          parsedActions.push(validated.data);
        }
      }

      // 执行操作，带进度报告
      const results: ActionResult[] = [];
      const startTime = Date.now();

      for (let i = 0; i < parsedActions.length; i++) {
        const action = parsedActions[i];
        sendProgress({ 
          type: 'step', 
          message: `执行第 ${i + 1}/${parsedActions.length} 个操作: ${action.type}`,
          step: i + 1,
          totalSteps: parsedActions.length
        });

        const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);
        const result = await executor.executeAction(action);
        results.push(result);

        if (!result.success) {
          sendProgress({ type: 'error', message: `操作失败: ${action.type} - ${result.error}` });
        }
      }

      const executionTime = Date.now() - startTime;
      const success = results.every(r => r.success);

      sendProgress({ 
        type: 'complete', 
        message: `执行完成: ${results.filter(r => r.success).length}/${parsedActions.length} 成功` 
      });

      // 发送最终结果
      const finalResult: ExecuteResponse = {
        success,
        results,
        executionTime,
      };

      if (streaming) {
        res.write(`data: ${JSON.stringify({ type: 'result', ...finalResult })}\n\n`);
        res.end();
      } else {
        res.json(finalResult);
      }
    } catch (error) {
      console.error('Execute error:', error);
      if (streaming) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: error instanceof Error ? error.message : String(error) })}\n\n`);
        res.end();
      } else {
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : String(error),
        } as ExecuteResponse);
      }
    }
  }

  /**
   * 处理自动化执行请求 - 访问网站并让AI决定下一步操作（支持流式进度）
   */
  private async handleAutoExecute(req: Request, res: Response): Promise<void> {
    // 检查是否需要流式响应
    const streaming = req.headers.accept === 'text/event-stream';
    
    try {
      const { url, command, maxIterations = 5 } = req.body as {
        url?: string;
        command: string;
        maxIterations?: number;
      };

      if (!command) {
        res.status(400).json({
          success: false,
          error: 'command is required',
        } as ExecuteResponse);
        return;
      }

      // 如果是流式响应，设置SSE headers
      if (streaming) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        });
      }

      // 发送进度的辅助函数
      const sendProgress = (data: any) => {
        if (streaming) {
          res.write(`data: ${JSON.stringify(data)}\n\n`);
        }
        console.log(`[进度] ${data.type}: ${data.message}`);
      };

      sendProgress({ type: 'start', message: '开始自动化执行' });

      // 如果提供了URL，先导航
      if (url) {
        sendProgress({ type: 'step', message: `正在导航到: ${url}` });
        console.log(`Navigating to: ${url}`);
        const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);
        const navResult = await executor.executeAction({ type: 'navigate', url });

        if (!navResult.success) {
          sendProgress({ type: 'error', message: `导航失败: ${navResult.error}` });
          if (streaming) {
            res.write(`data: ${JSON.stringify({ type: 'result', success: false, error: `导航失败: ${navResult.error}` })}\n\n`);
            res.end();
          } else {
            res.json({ success: false, error: `导航失败: ${navResult.error}` });
          }
          return;
        }
      }

      sendProgress({ type: 'step', message: '正在获取页面内容...' });
      
      // 获取当前页面HTML
      console.log(`[Server] 获取浏览器页面...`);
      const page = await this.browserConnection.getPage();
      console.log(`[Server] 获取页面成功, URL: ${page.url()}`);
      
      console.log(`[Server] 获取页面HTML内容...`);
      const htmlStartTime = Date.now();
      const htmlContent = await page.content();
      console.log(`[Server] 获取HTML完成, 耗时: ${Date.now() - htmlStartTime}ms, 长度: ${htmlContent.length} 字符`);
      
      console.log(`[Server] 获取页面信息...`);
      const pageInfo = await page.evaluate(() => ({
        title: document.title,
        url: window.location.href,
      }));

      console.log(`[Server] 页面加载完成: ${pageInfo.title} (${pageInfo.url})`);
      sendProgress({ type: 'step', message: `页面加载完成: ${pageInfo.title}` });

      // 构建上下文，包含页面HTML
      const context = `当前页面: ${pageInfo.title}
URL: ${pageInfo.url}

页面HTML源代码:
${htmlContent}`;

      sendProgress({ type: 'step', message: '正在调用AI分析页面...' });
      // 发送命令和页面内容给AI
      const aiResponse = await this.qianfanClient.parseCommand(command, context, true);

      if (!aiResponse.success || !aiResponse.actions) {
        sendProgress({ type: 'error', message: `AI解析失败: ${aiResponse.error}` });
        if (streaming) {
          res.write(`data: ${JSON.stringify({ type: 'result', success: false, error: aiResponse.error || 'AI解析失败' })}\n\n`);
          res.end();
        } else {
          res.json({ success: false, error: aiResponse.error || 'AI解析失败' });
        }
        return;
      }

      console.log('AI返回的操作:', JSON.stringify(aiResponse.actions));
      sendProgress({ type: 'step', message: `AI分析完成，将执行 ${aiResponse.actions.length} 个操作` });

      // 执行AI返回的操作，带进度报告
      const results: ActionResult[] = [];
      const startTime = Date.now();

      for (let i = 0; i < aiResponse.actions.length; i++) {
        const action = aiResponse.actions[i];
        sendProgress({ 
          type: 'step', 
          message: `执行第 ${i + 1}/${aiResponse.actions.length} 个操作: ${action.type}`,
          step: i + 1,
          totalSteps: aiResponse.actions.length
        });

        const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);
        const result = await executor.executeAction(action);
        results.push(result);

        if (!result.success) {
          sendProgress({ type: 'error', message: `操作失败: ${action.type} - ${result.error}` });
        }
      }

      const executionTime = Date.now() - startTime;
      const success = results.every(r => r.success);

      sendProgress({ 
        type: 'complete', 
        message: `执行完成: ${results.filter(r => r.success).length}/${aiResponse.actions!.length} 成功` 
      });

      // 发送最终结果
      const finalResult: ExecuteResponse = {
        success,
        results,
        executionTime,
        pageInfo: {
          title: pageInfo.title,
          url: pageInfo.url,
        },
      };

      if (streaming) {
        res.write(`data: ${JSON.stringify({ type: 'result', ...finalResult })}\n\n`);
        res.end();
      } else {
        res.json(finalResult);
      }
    } catch (error) {
      console.error('Auto execute error:', error);
      if (streaming) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: error instanceof Error ? error.message : String(error) })}\n\n`);
        res.end();
      } else {
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : String(error),
        } as ExecuteResponse);
      }
    }
  }

  /**
   * 处理导航请求
   */
  private async handleNavigate(req: Request, res: Response): Promise<void> {
    try {
      const { url, waitUntil = 'networkidle2' } = req.body as {
        url: string;
        waitUntil?: 'load' | 'domcontentloaded' | 'networkidle0' | 'networkidle2';
      };

      if (!url) {
        res.status(400).json({
          success: false,
          error: 'url is required',
        });
        return;
      }

      const executor = new ActionExecutor(this.browserConnection, this.config.browser.defaultTimeout);

      // 先导航
      const navResult = await executor.executeAction({
        type: 'navigate',
        url,
      });

      if (!navResult.success) {
        res.json({
          success: false,
          error: navResult.error,
        });
        return;
      }

      // 获取页面HTML和基本信息
      const page = await this.browserConnection.getPage();
      const htmlContent = await page.content();
      const pageInfo = await page.evaluate(() => ({
        title: document.title,
        url: window.location.href,
        readyState: document.readyState,
      }));

      res.json({
        success: true,
        data: {
          url: pageInfo.url,
          title: pageInfo.title,
          readyState: pageInfo.readyState,
          htmlLength: htmlContent.length,
          html: htmlContent, // 返回完整HTML
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 处理获取HTML请求
   */
  private async handleGetHtml(req: Request, res: Response): Promise<void> {
    try {
      const page = await this.browserConnection.getPage();
      const url = page.url();

      if (url === 'about:blank') {
        res.json({
          success: false,
          error: '当前页面为空白页',
        });
        return;
      }

      const htmlContent = await page.content();
      const pageInfo = await page.evaluate(() => ({
        title: document.title,
        url: window.location.href,
      }));

      res.json({
        success: true,
        data: {
          title: pageInfo.title,
          url: pageInfo.url,
          htmlLength: htmlContent.length,
          html: htmlContent,
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 处理截图请求
   */
  private async handleScreenshot(req: Request, res: Response): Promise<void> {
    try {
      const { selector, fullPage } = req.query;

      const executor = new ActionExecutor(this.browserConnection);

      const result = await executor.executeAction({
        type: 'screenshot',
        selector: selector as string,
        fullPage: fullPage === 'true',
      });

      res.json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 处理页面信息请求
   */
  private async handlePageInfo(req: Request, res: Response): Promise<void> {
    try {
      const executor = new ActionExecutor(this.browserConnection);

      const [urlResult, titleResult] = await Promise.all([
        executor.executeAction({ type: 'getUrl' }),
        executor.executeAction({ type: 'getTitle' }),
      ]);

      res.json({
        success: true,
        data: {
          url: urlResult.data?.url,
          title: titleResult.data?.title,
        },
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 处理清除上下文请求
   */
  private handleClearContext(req: Request, res: Response): void {
    this.qianfanClient.clearHistory();
    res.json({ success: true, message: 'Context cleared' });
  }

  /**
   * 处理重连请求
   */
  private async handleReconnect(req: Request, res: Response): Promise<void> {
    try {
      await this.browserConnection.reconnect();
      res.json({ success: true, message: 'Browser reconnected' });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 获取页面上下文
   */
  private async getPageContext(includeHtml: boolean = false): Promise<string> {
    console.log(`[Server] getPageContext 开始, includeHtml: ${includeHtml}`);
    try {
      console.log(`[Server] 获取浏览器页面...`);
      const page = await this.browserConnection.getPage();
      const url = page.url();
      console.log(`[Server] 当前页面URL: ${url}`);

      if (url === 'about:blank') {
        console.log(`[Server] 页面为空白页, 返回空上下文`);
        return '当前页面为空白页';
      }

      // 获取页面基本信息
      console.log(`[Server] 获取页面基本信息...`);
      const info = await page.evaluate(() => {
        const title = document.title;
        const url = window.location.href;
        const forms = document.querySelectorAll('form').length;
        const inputs = document.querySelectorAll('input, textarea, select').length;
        const buttons = document.querySelectorAll('button, input[type="submit"], input[type="button"]').length;
        const links = document.querySelectorAll('a[href]').length;

        return { title, url, forms, inputs, buttons, links };
      });
      console.log(`[Server] 页面信息: 标题="${info.title}", URL="${info.url}"`);

      let context = `当前页面: ${info.title}
URL: ${info.url}
表单数量: ${info.forms}
输入元素数量: ${info.inputs}
按钮数量: ${info.buttons}
链接数量: ${info.links}`;

      // 如果需要包含HTML源代码
      if (includeHtml) {
        console.log(`[Server] 获取页面HTML内容...`);
        const htmlStartTime = Date.now();
        const htmlContent = await page.content();
        console.log(`[Server] 获取HTML完成, 耗时: ${Date.now() - htmlStartTime}ms, 长度: ${htmlContent.length} 字符`);
        context += `\n\n页面HTML源代码:\n${htmlContent}`;
      }

      console.log(`[Server] getPageContext 完成, 总长度: ${context.length} 字符`);
      return context;
    } catch (error) {
      console.error(`[Server] getPageContext 失败:`, error);
      return '';
    }
  }

  /**
   * 启动服务器
   */
  async start(): Promise<void> {
    const port = this.config.server?.port || 3000;

    // 连接浏览器
    await this.browserConnection.connect();

    return new Promise((resolve) => {
      this.server = this.app.listen(port, () => {
        console.log(`Server started on port ${port}`);
        console.log(`Health check: http://localhost:${port}/health`);
        console.log(`Execute API (带HTML): POST http://localhost:${port}/api/execute`);
        console.log(`Auto Execute API: POST http://localhost:${port}/api/auto`);
        console.log(`Navigate API: POST http://localhost:${port}/api/navigate`);
        console.log(`Get HTML API: GET http://localhost:${port}/api/html`);
        resolve();
      });
    });
  }

  /**
   * 停止服务器
   */
  async stop(): Promise<void> {
    await this.browserConnection.disconnect();
    if (this.server) {
      this.server.close();
    }
  }

  /**
   * 处理SSE进度请求
   */
  private handleProgressSSE(req: Request, res: Response): void {
    const requestId = req.params.requestId;
    
    // 设置SSE headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // 发送初始连接消息
    res.write(`data: ${JSON.stringify({ type: 'connected', requestId })}\n\n`);

    // 获取或创建进度发射器
    let emitter = this.progressManager.getEmitter(requestId);
    if (!emitter) {
      // 如果没有找到发射器，创建一个新的（用于测试）
      emitter = this.progressManager.createEmitter(requestId);
      emitter.start('等待操作开始...');
    }

    // 监听进度事件
    const progressHandler = (event: ProgressEvent) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      
      // 如果是完成或错误事件，关闭连接
      if (event.type === 'complete' || event.type === 'error') {
        setTimeout(() => {
          res.end();
        }, 1000);
      }
    };

    emitter.on('progress', progressHandler);

    // 处理客户端断开连接
    req.on('close', () => {
      emitter?.off('progress', progressHandler);
    });
  }

  /**
   * 获取活跃请求列表
   */
  private handleActiveRequests(req: Request, res: Response): void {
    const activeRequests = this.progressManager.getActiveRequests();
    res.json({
      success: true,
      activeRequests,
      count: activeRequests.length,
    });
  }

  /**
   * 获取Express应用实例
   */
  getApp(): express.Application {
    return this.app;
  }
}
