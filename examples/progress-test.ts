import 'dotenv/config';
import fetch from 'node-fetch';

const SERVER_URL = 'http://localhost:3000';

async function testProgress() {
  console.log('=== 测试进度显示功能 ===\n');

  // 测试: 流式执行请求
  console.log('测试: 发送执行请求（流式进度）...\n');

  try {
    const response = await fetch(`${SERVER_URL}/api/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',  // 请求流式响应
      },
      body: JSON.stringify({
        command: '打开百度搜索Puppeteer',
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    // 读取SSE流
    const reader = response.body;
    let buffer = '';

    reader?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.substring(6));
            
            // 根据类型显示不同的样式
            switch (data.type) {
              case 'start':
                console.log(`\x1b[32m[开始]\x1b[0m ${data.message}`);
                break;
              case 'step':
                if (data.step && data.totalSteps) {
                  console.log(`\x1b[33m[进度]\x1b[0m ${data.step}/${data.totalSteps}: ${data.message}`);
                } else {
                  console.log(`\x1b[33m[进度]\x1b[0m ${data.message}`);
                }
                break;
              case 'complete':
                console.log(`\x1b[36m[完成]\x1b[0m ${data.message}`);
                break;
              case 'error':
                console.log(`\x1b[31m[错误]\x1b[0m ${data.message}`);
                break;
              case 'result':
                console.log(`\n\x1b[32m=== 执行结果 ===\x1b[0m`);
                console.log(JSON.stringify(data, null, 2));
                break;
              default:
                console.log(`[${data.type}] ${data.message}`);
            }
          } catch (e) {
            // 忽略解析错误
          }
        }
      }
    });

    reader?.on('end', () => {
      console.log('\n=== 流结束 ===');
    });

  } catch (error) {
    console.error('请求失败:', error);
  }
}

// 运行测试
testProgress().catch(console.error);
