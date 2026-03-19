import { EventEmitter } from 'events';

export interface ProgressEvent {
  type: 'start' | 'step' | 'complete' | 'error';
  message: string;
  step?: number;
  totalSteps?: number;
  action?: string;
  data?: any;
  timestamp: number;
}

/**
 * 进度事件发射器
 */
export class ProgressEmitter extends EventEmitter {
  private requestId: string;
  private totalSteps: number = 0;
  private currentStep: number = 0;

  constructor(requestId: string) {
    super();
    this.requestId = requestId;
  }

  /**
   * 发送开始事件
   */
  start(message: string, totalSteps?: number): void {
    this.totalSteps = totalSteps || 0;
    this.currentStep = 0;
    this.emit('progress', {
      type: 'start',
      message,
      step: 0,
      totalSteps: this.totalSteps,
      timestamp: Date.now(),
    } as ProgressEvent);
  }

  /**
   * 发送步骤事件
   */
  step(message: string, action?: string, data?: any): void {
    this.currentStep++;
    this.emit('progress', {
      type: 'step',
      message,
      step: this.currentStep,
      totalSteps: this.totalSteps,
      action,
      data,
      timestamp: Date.now(),
    } as ProgressEvent);
  }

  /**
   * 发送完成事件
   */
  complete(message: string, data?: any): void {
    this.emit('progress', {
      type: 'complete',
      message,
      step: this.currentStep,
      totalSteps: this.totalSteps,
      data,
      timestamp: Date.now(),
    } as ProgressEvent);
  }

  /**
   * 发送错误事件
   */
  error(message: string, error?: any): void {
    this.emit('progress', {
      type: 'error',
      message,
      step: this.currentStep,
      totalSteps: this.totalSteps,
      data: error,
      timestamp: Date.now(),
    } as ProgressEvent);
  }

  /**
   * 获取请求ID
   */
  getRequestId(): string {
    return this.requestId;
  }
}

/**
 * 全局进度管理器
 */
export class ProgressManager {
  private static instance: ProgressManager;
  private emitters: Map<string, ProgressEmitter> = new Map();

  private constructor() {}

  static getInstance(): ProgressManager {
    if (!ProgressManager.instance) {
      ProgressManager.instance = new ProgressManager();
    }
    return ProgressManager.instance;
  }

  /**
   * 创建新的进度发射器
   */
  createEmitter(requestId?: string): ProgressEmitter {
    const id = requestId || `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const emitter = new ProgressEmitter(id);
    this.emitters.set(id, emitter);
    
    // 监听完成或错误事件，自动清理
    emitter.on('progress', (event: ProgressEvent) => {
      if (event.type === 'complete' || event.type === 'error') {
        setTimeout(() => {
          this.emitters.delete(id);
        }, 5000); // 5秒后清理
      }
    });
    
    return emitter;
  }

  /**
   * 获取进度发射器
   */
  getEmitter(requestId: string): ProgressEmitter | undefined {
    return this.emitters.get(requestId);
  }

  /**
   * 移除进度发射器
   */
  removeEmitter(requestId: string): void {
    this.emitters.delete(requestId);
  }

  /**
   * 获取所有活跃的请求ID
   */
  getActiveRequests(): string[] {
    return Array.from(this.emitters.keys());
  }
}