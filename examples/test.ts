import 'dotenv/config';
import { PuppeteerAI } from '../src';

async function main() {
  // 配置
  const ai = new PuppeteerAI({
    browser: {
      wsEndpoint: process.env.BROWSER_WS_ENDPOINT || 'ws://localhost:9222',
      defaultTimeout: 30000,
    },
    qianfan: {
      apiKey: process.env.QIANFAN_API_KEY || '',
    },
  });

  try {
    // 初始化连接
    await ai.init();
    console.log('Connected to browser\n');

    // ==================== 示例1: 使用自然语言 ====================
    console.log('=== 示例1: 自然语言指令 ===');
    console.log('指令: 打开百度搜索Puppeteer\n');

    const result1 = await ai.execute('打开百度搜索Puppeteer');
    console.log('执行结果:', JSON.stringify(result1, null, 2), '\n');

    // 等待一下让页面加载
    await new Promise(r => setTimeout(r, 2000));

    // ==================== 示例2: 使用结构化操作 ====================
    console.log('=== 示例2: 结构化操作 ===');
    console.log('执行: 导航到GitHub并截图\n');

    const result2 = await ai.execute([
      { type: 'navigate', url: 'https://github.com' },
      { type: 'wait', selector: 'body', timeout: 5000 },
      { type: 'screenshot', fullPage: false },
    ]);
    console.log('执行结果:', JSON.stringify(result2, null, 2), '\n');

    // ==================== 示例3: 获取页面信息 ====================
    console.log('=== 示例3: 获取页面信息 ===');
    const url = await ai.getUrl();
    const title = await ai.getTitle();
    console.log('当前URL:', url);
    console.log('页面标题:', title, '\n');

    // ==================== 示例4: 获取元素 ====================
    console.log('=== 示例4: 获取页面元素 ===');
    const elementsResult = await ai.getElements('a', 5);
    console.log('链接元素:', JSON.stringify(elementsResult.data, null, 2), '\n');

    // ==================== 示例5: 保持上下文的多轮对话 ====================
    console.log('=== 示例5: 多轮对话 ===');
    console.log('第一轮: 现在在什么页面?');

    // 清除之前的上下文
    ai.clearContext();

    // 获取当前页面文本
    const textResult = await ai.getText('body');
    console.log('页面内容片段:', textResult.data?.text?.substring(0, 200), '...\n');

  } catch (error) {
    console.error('Error:', error);
  } finally {
    // 断开连接
    await ai.disconnect();
  }
}

main().catch(console.error);
