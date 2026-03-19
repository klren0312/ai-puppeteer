import puppeteer, { Browser, Page, ConnectOptions } from 'puppeteer-core';
import { BrowserConfig } from '../types';

export class BrowserConnection {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private config: BrowserConfig;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private connecting = false;
  private lastConnectTime = 0;

  constructor(config: BrowserConfig) {
    this.config = config;
  }

  /**
   * 带超时的 isConnected 检查
   */
  private async checkConnected(): Promise<boolean> {
    if (!this.browser) return false;
    try {
      // 使用 Promise.race 添加超时保护
      const result = await Promise.race([
        Promise.resolve(this.browser!.isConnected()),
        new Promise<boolean>((_, reject) =>
          setTimeout(() => reject(new Error('isConnected timeout')), 5000)
        ),
      ]);
      return result;
    } catch {
      return false;
    }
  }

  /**
   * 连接到远程浏览器
   */
  async connect(): Promise<Browser> {
    // 防止重复连接 - 带超时
    if (this.connecting) {
      const maxWait = 30000; // 最多等待30秒
      const startTime = Date.now();
      while (this.connecting && Date.now() - startTime < maxWait) {
        await new Promise(r => setTimeout(r, 100));
      }
      if (await this.checkConnected()) {
        return this.browser!;
      }
    }

    // 检查现有连接是否有效
    if (this.browser) {
      try {
        if (await this.checkConnected()) {
          // 验证连接是否真的可用 - 带超时
          const pages = await Promise.race([
            this.browser.pages(),
            new Promise<Page[] | undefined>((_, reject) =>
              setTimeout(() => reject(new Error('pages() timeout')), 5000)
            ),
          ]);
          if (pages !== undefined) {
            return this.browser;
          }
        }
      } catch {
        // 连接已失效，重置
        this.browser = null;
        this.page = null;
      }
    }

    this.connecting = true;

    try {
      console.log(`Connecting to browser: ${this.config.wsEndpoint}`);

      const options: ConnectOptions = {
        browserWSEndpoint: this.config.wsEndpoint,
        defaultViewport: this.config.defaultViewport || { width: 1280, height: 720 },
      };

      this.browser = await puppeteer.connect(options);
      this.reconnectAttempts = 0;
      this.lastConnectTime = Date.now();

      console.log('Connected to browser via WebSocket');

      // 监听断开事件 - 延迟处理避免误判
      this.browser.on('disconnected', () => {
        const elapsed = Date.now() - this.lastConnectTime;
        console.log(`[Browser] 连接断开, 已连接时间: ${elapsed}ms`);

        // 只在连接稳定一段时间后才认为真正断开
        if (elapsed > 5000) {
          console.log(`[Browser] 标记为已断开`);
          this.browser = null;
          this.page = null;
        } else {
          console.log(`[Browser] 连接时间太短，可能是误判，忽略`);
        }
      });

      return this.browser;
    } catch (error) {
      console.error('Connection error:', error);
      this.browser = null;
      throw new Error(`Failed to connect to browser: ${error}`);
    } finally {
      this.connecting = false;
    }
  }

  /**
   * 验证页面是否有效（带超时）
   */
  private async validatePage(page: Page): Promise<boolean> {
    try {
      await Promise.race([
        page.evaluate(() => true),
        new Promise<boolean>((_, reject) =>
          setTimeout(() => reject(new Error('Page validate timeout')), 5000)
        ),
      ]);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 获取或创建页面
   */
  async getPage(): Promise<Page> {
    console.log(`[Browser] getPage 开始`);
    // 确保浏览器已连接
    let retries = 3;
    while (retries > 0) {
      try {
        console.log(`[Browser] 检查连接状态...`);
        if (!this.browser || !(await this.checkConnected())) {
          console.log(`[Browser] 连接无效，尝试重新连接...`);
          await this.connect();
        }

        if (!this.browser) {
          throw new Error('Browser connection failed');
        }

        // 检查缓存的页面是否仍然有效
        if (this.page && !this.page.isClosed()) {
          console.log(`[Browser] 验证缓存页面...`);
          if (await this.validatePage(this.page)) {
            console.log(`[Browser] 缓存页面有效, URL: ${this.page.url()}`);
            return this.page;
          }
          console.log('[Browser] 缓存页面无效，获取新页面');
          this.page = null;
        }

        // 获取现有页面
        console.log(`[Browser] 获取现有页面...`);
        const pages = await Promise.race([
          this.browser.pages(),
          new Promise<Page[]>((_, reject) =>
            setTimeout(() => reject(new Error('Get pages timeout')), 5000)
          ),
        ]);
        console.log(`[Browser] 找到 ${pages.length} 个页面`);

        for (const p of pages) {
          if (!p.isClosed()) {
            if (await this.validatePage(p)) {
              this.page = p;
              this.page.setDefaultTimeout(this.config.defaultTimeout || 30000);
              console.log(`[Browser] 使用现有页面, URL: ${p.url()}`);
              return this.page;
            }
          }
        }

        // 创建新页面
        console.log(`[Browser] 创建新页面...`);
        this.page = await this.browser.newPage();
        this.page.setDefaultTimeout(this.config.defaultTimeout || 30000);
        console.log(`[Browser] 新页面创建成功`);

        return this.page;
      } catch (error) {
        retries--;
        console.error(`[Browser] 获取页面失败, 剩余重试次数: ${retries}`, error);

        // 重置连接状态
        this.browser = null;
        this.page = null;

        if (retries > 0) {
          console.log(`[Browser] 等待500ms后重试...`);
          await new Promise(r => setTimeout(r, 500));
        } else {
          throw error;
        }
      }
    }

    throw new Error('Failed to get page after retries');
  }

  /**
   * 创建新页面
   */
  async newPage(): Promise<Page> {
    if (!this.browser || !(await this.checkConnected())) {
      await this.connect();
    }

    const page = await this.browser!.newPage();
    page.setDefaultTimeout(this.config.defaultTimeout || 30000);
    return page;
  }

  /**
   * 关闭当前页面
   */
  async closePage(): Promise<void> {
    if (this.page && !this.page.isClosed()) {
      await this.page.close();
      this.page = null;
    }
  }

  /**
   * 获取浏览器实例
   */
  getBrowser(): Browser | null {
    return this.browser;
  }

  /**
   * 检查是否已连接（同步方法，用于快速检查）
   */
  isConnected(): boolean {
    return this.browser !== null;
  }

  /**
   * 异步检查连接状态（更可靠）
   */
  async isConnectedAsync(): Promise<boolean> {
    return await this.checkConnected();
  }

  /**
   * 断开连接（不关闭远程浏览器）
   */
  async disconnect(): Promise<void> {
    this.page = null;
    if (this.browser) {
      try {
        this.browser.disconnect();
      } catch {
        // 忽略断开错误
      }
      this.browser = null;
    }
    console.log('Disconnected from browser');
  }

  /**
   * 重连
   */
  async reconnect(): Promise<Browser> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      throw new Error('Max reconnect attempts reached');
    }

    this.reconnectAttempts++;
    console.log(`Reconnecting... Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);

    await this.disconnect();
    return this.connect();
  }

  /**
   * 获取所有页面
   */
  async getPages(): Promise<Page[]> {
    if (!this.browser || !(await this.checkConnected())) {
      await this.connect();
    }
    return this.browser!.pages();
  }
}
