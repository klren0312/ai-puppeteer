import { Page } from 'puppeteer-core';
import { BrowserConnection } from '../browser/connection';
import { BrowserAction, ActionResult, ExecutionResult } from '../types';
import { ProgressEmitter } from '../progress';

/**
 * 浏览器操作执行器
 */
export class ActionExecutor {
  private browserConnection: BrowserConnection;
  private defaultTimeout: number;
  private progressEmitter?: ProgressEmitter;

  constructor(browserConnection: BrowserConnection, defaultTimeout: number = 30000, progressEmitter?: ProgressEmitter) {
    this.browserConnection = browserConnection;
    this.defaultTimeout = defaultTimeout;
    this.progressEmitter = progressEmitter;
  }

  /**
   * 获取有效页面
   */
  private async getActivePage(): Promise<Page> {
    return this.browserConnection.getPage();
  }

  /**
   * 执行单个操作
   */
  async executeAction(action: BrowserAction): Promise<ActionResult> {
    try {
      const startTime = Date.now();
      const page = await this.getActivePage();
      let data: any;

      // 报告操作开始
      if (this.progressEmitter) {
        this.progressEmitter.step(`执行操作: ${action.type}`, action.type, { action });
      }

      switch (action.type) {
        case 'navigate':
          data = await this.navigate(page, action.url);
          break;

        case 'click':
          data = await this.click(page, action.selector, action.timeout);
          break;

        case 'type':
          data = await this.type(page, action.selector, action.text, action.delay);
          break;

        case 'screenshot':
          data = await this.screenshot(page, action.selector, action.fullPage);
          break;

        case 'getText':
          data = await this.getText(page, action.selector);
          break;

        case 'getAttribute':
          data = await this.getAttribute(page, action.selector, action.attribute);
          break;

        case 'evaluate':
          data = await this.evaluate(page, action.script);
          break;

        case 'wait':
          data = await this.wait(page, action.selector, action.timeout, action.waitFor);
          break;

        case 'scroll':
          data = await this.scroll(page, action.direction, action.distance);
          break;

        case 'goBack':
          data = await this.goBack(page);
          break;

        case 'goForward':
          data = await this.goForward(page);
          break;

        case 'refresh':
          data = await this.refresh(page);
          break;

        case 'close':
          data = await this.closePage(page);
          break;

        case 'select':
          data = await this.select(page, action.selector, action.value);
          break;

        case 'hover':
          data = await this.hover(page, action.selector);
          break;

        case 'waitAndClick':
          data = await this.waitAndClick(page, action.selector, action.timeout);
          break;

        case 'getElements':
          data = await this.getElements(page, action.selector, action.limit);
          break;

        case 'getUrl':
          data = await this.getUrl(page);
          break;

        case 'getTitle':
          data = await this.getTitle(page);
          break;

        default:
          throw new Error(`Unknown action type: ${(action as any).type}`);
      }

      return {
        success: true,
        data: {
          ...data,
          executionTime: Date.now() - startTime,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 执行多个操作
   */
  async executeActions(actions: BrowserAction[]): Promise<ExecutionResult> {
    const startTime = Date.now();
    const results: ActionResult[] = [];

    // 报告开始执行
    if (this.progressEmitter) {
      this.progressEmitter.start(`开始执行 ${actions.length} 个操作`, actions.length);
    }

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      
      // 报告当前步骤
      if (this.progressEmitter) {
        this.progressEmitter.step(`执行第 ${i + 1}/${actions.length} 个操作: ${action.type}`, action.type, { 
          currentIndex: i + 1,
          totalActions: actions.length,
          action 
        });
      }

      const result = await this.executeAction(action);
      results.push(result);

      // 如果某个操作失败，记录但继续执行
      if (!result.success) {
        console.warn(`Action failed: ${action.type}`, result.error);
        if (this.progressEmitter) {
          this.progressEmitter.error(`操作失败: ${action.type}`, result.error);
        }
      }
    }

    // 报告完成
    if (this.progressEmitter) {
      const successCount = results.filter(r => r.success).length;
      this.progressEmitter.complete(`执行完成: ${successCount}/${actions.length} 成功`, {
        successCount,
        totalActions: actions.length,
        executionTime: Date.now() - startTime,
      });
    }

    return {
      success: results.every(r => r.success),
      results,
      totalActions: actions.length,
      executionTime: Date.now() - startTime,
    };
  }

  // ==================== 具体操作实现 ====================

  private async navigate(page: Page, url: string): Promise<{ url: string; title: string }> {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.defaultTimeout });
    // 等待页面稳定
    await page.waitForNetworkIdle({ idleTime: 500 }).catch(() => {});
    return {
      url: page.url(),
      title: await page.title(),
    };
  }

  private async click(page: Page, selector: string, timeout?: number): Promise<{ clicked: boolean }> {
    await page.waitForSelector(selector, { timeout: timeout || this.defaultTimeout });
    await page.click(selector);
    return { clicked: true };
  }

  private async type(page: Page, selector: string, text: string, delay?: number): Promise<{ typed: string }> {
    await page.waitForSelector(selector, { timeout: this.defaultTimeout });
    await page.type(selector, text, { delay: delay || 50 });
    return { typed: text };
  }

  private async screenshot(page: Page, selector?: string, fullPage?: boolean): Promise<{ image: string }> {
    let buffer: Buffer;

    if (selector) {
      const element = await page.$(selector);
      if (!element) {
        throw new Error(`Element not found: ${selector}`);
      }
      buffer = await element.screenshot() as Buffer;
    } else {
      buffer = await page.screenshot({ fullPage: fullPage || false }) as Buffer;
    }

    return { image: buffer.toString('base64') };
  }

  private async getText(page: Page, selector?: string): Promise<{ text: string }> {
    let text: string;

    if (selector) {
      const element = await page.$(selector);
      if (!element) {
        throw new Error(`Element not found: ${selector}`);
      }
      text = await element.evaluate(el => el.textContent || '') as string;
    } else {
      text = await page.evaluate(() => document.body?.textContent || '') as string;
    }

    return { text: text.trim() };
  }

  private async getAttribute(page: Page, selector: string, attribute: string): Promise<{ value: string | null }> {
    const element = await page.$(selector);
    if (!element) {
      throw new Error(`Element not found: ${selector}`);
    }

    const value = await element.evaluate(
      (el, attr) => el.getAttribute(attr),
      attribute
    ) as string | null;

    return { value };
  }

  private async evaluate(page: Page, script: string): Promise<{ result: any }> {
    const result = await page.evaluate(script);
    return { result };
  }

  private async wait(page: Page, selector?: string, timeout?: number, waitFor?: string): Promise<{ waited: boolean }> {
    const actualTimeout = timeout || this.defaultTimeout;

    switch (waitFor) {
      case 'navigation':
        await page.waitForNavigation({ timeout: actualTimeout });
        break;

      case 'timeout':
        await new Promise(resolve => setTimeout(resolve, timeout || 1000));
        break;

      case 'selector':
      default:
        if (selector) {
          await page.waitForSelector(selector, { timeout: actualTimeout });
        } else {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        break;
    }

    return { waited: true };
  }

  private async scroll(page: Page, direction: string, distance?: number): Promise<{ scrolled: boolean }> {
    const scrollAmount = distance || 500;
    let scrollScript: string;

    switch (direction) {
      case 'up':
        scrollScript = `window.scrollBy(0, -${scrollAmount})`;
        break;
      case 'down':
        scrollScript = `window.scrollBy(0, ${scrollAmount})`;
        break;
      case 'left':
        scrollScript = `window.scrollBy(-${scrollAmount}, 0)`;
        break;
      case 'right':
        scrollScript = `window.scrollBy(${scrollAmount}, 0)`;
        break;
      default:
        scrollScript = `window.scrollBy(0, ${scrollAmount})`;
    }

    await page.evaluate(scrollScript);
    return { scrolled: true };
  }

  private async goBack(page: Page): Promise<{ url: string }> {
    await page.goBack({ waitUntil: 'domcontentloaded' });
    return { url: page.url() };
  }

  private async goForward(page: Page): Promise<{ url: string }> {
    await page.goForward({ waitUntil: 'domcontentloaded' });
    return { url: page.url() };
  }

  private async refresh(page: Page): Promise<{ url: string; title: string }> {
    await page.reload({ waitUntil: 'domcontentloaded' });
    return {
      url: page.url(),
      title: await page.title(),
    };
  }

  private async closePage(page: Page): Promise<{ closed: boolean }> {
    await page.close();
    return { closed: true };
  }

  private async select(page: Page, selector: string, value: string): Promise<{ selected: string[] }> {
    await page.waitForSelector(selector, { timeout: this.defaultTimeout });
    const result = await page.select(selector, value);
    return { selected: result };
  }

  private async hover(page: Page, selector: string): Promise<{ hovered: boolean }> {
    await page.hover(selector);
    return { hovered: true };
  }

  private async waitAndClick(page: Page, selector: string, timeout?: number): Promise<{ clicked: boolean }> {
    const actualTimeout = timeout || this.defaultTimeout;
    await page.waitForSelector(selector, { timeout: actualTimeout });
    await page.click(selector);
    return { clicked: true };
  }

  private async getElements(page: Page, selector: string, limit?: number): Promise<{ elements: any[] }> {
    const elements = await page.$$(selector);
    const limitedElements = limit ? elements.slice(0, limit) : elements;

    const results = await Promise.all(
      limitedElements.map(async (element) => {
        return await element.evaluate((el) => ({
          tagName: el.tagName,
          text: el.textContent?.trim() || '',
          href: (el as HTMLAnchorElement).href || null,
          src: (el as HTMLImageElement).src || null,
          id: el.id || null,
          className: el.className || null,
        }));
      })
    );

    return { elements: results };
  }

  private async getUrl(page: Page): Promise<{ url: string }> {
    return { url: page.url() };
  }

  private async getTitle(page: Page): Promise<{ title: string }> {
    return { title: await page.title() };
  }
}
