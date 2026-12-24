import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { GatewayUserContext } from '@libs/contracts';
import { encodeUserContext, signEncodedContext } from '@libs/auth';
import { unwrapResponseEnvelope } from '../../../../../src/shared/common/utils/unwrap-response-envelope';
import type { ProjectResponse } from '../../../../../src/modules/projects/projects.service';

/**
 * 规范化服务 base URL：去尾斜杠并保证以 `/api` 结尾。
 * `.env.example` 约定 `*_SERVICE_URL` 为 origin（如 `http://localhost:3001`，不带 `/api`），
 * 与 gateway-proxy / agent-client 等其它内部客户端一致；此处统一补齐 `/api`，
 * 避免配置了不带 `/api` 的 origin 时拼出缺前缀的 URL（历史默认值带 `/api` 掩盖了该问题）。
 */
function normalizeServiceBaseUrl(value: string | undefined, fallback: string): string {
  const origin = String(value || fallback).trim().replace(/\/+$/, '');
  return origin.endsWith('/api') ? origin : `${origin}/api`;
}

@Injectable()
export class InternalApiClient {
  private readonly logger = new Logger(InternalApiClient.name);
  private readonly backendBaseUrl = normalizeServiceBaseUrl(process.env.LEGACY_SERVICE_URL, 'http://localhost:3001');
  private readonly agentsBaseUrl = normalizeServiceBaseUrl(process.env.AGENTS_SERVICE_URL, 'http://localhost:3002');
  private readonly contextSecret = String(process.env.INTERNAL_CONTEXT_SECRET || '').trim();

  constructor() {
    if (!this.contextSecret) {
      throw new Error('INTERNAL_CONTEXT_SECRET is required');
    }
  }

  buildSignedHeaders(context?: { actorId?: string; actorRole?: string; originSessionId?: string }): Record<string, string> {
    const now = Date.now();
    const actorId = String(context?.actorId || 'agents-service').trim() || 'agents-service';
    const actorRole = String(context?.actorRole || 'system').trim() || 'system';
    const originSessionId = String(context?.originSessionId || '').trim();
    const userContext: GatewayUserContext = {
      employeeId: actorId,
      role: actorRole,
      issuedAt: now,
      expiresAt: now + 60 * 1000,
    };
    const encoded = encodeUserContext(userContext);
    const signature = signEncodedContext(encoded, this.contextSecret);
    return {
      'x-user-context': encoded,
      'x-user-signature': signature,
      'x-actor-id': actorId,
      'x-actor-role': actorRole,
      ...(originSessionId ? { 'x-origin-session-id': originSessionId } : {}),
      'content-type': 'application/json',
    };
  }

  async callMeetingApi(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    endpoint: string,
    body?: any,
  ): Promise<any> {
    return this.callApi({
      system: 'Meeting',
      errorCode: 'meeting_api_request_failed',
      method,
      endpoint,
      url: `${this.backendBaseUrl}/meetings${endpoint}`,
      body,
    });
  }

  async callInnerMessageApi(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    endpoint: string,
    body?: any,
  ): Promise<any> {
    return this.callApi({
      system: 'InnerMessage',
      errorCode: 'inner_message_api_request_failed',
      method,
      endpoint,
      url: `${this.agentsBaseUrl}/inner-messages${endpoint}`,
      body,
    });
  }

  async callAgentsApi(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    endpoint: string,
    body?: any,
  ): Promise<any> {
    return this.callApi({
      system: 'Agents',
      errorCode: 'agents_api_request_failed',
      method,
      endpoint,
      url: `${this.agentsBaseUrl}${endpoint}`,
      body,
    });
  }

  /** REQ-012：加 connector key 后通知根后端 onboarding → in-progress。 */
  async markEmployeeOnboardingInProgress(employeeId: string): Promise<any> {
    return this.callApi({
      system: 'EmployeeOnboarding',
      errorCode: 'employee_onboarding_api_request_failed',
      method: 'POST',
      endpoint: `/${employeeId}/onboarding/in-progress`,
      url: `${this.backendBaseUrl}/employees/${employeeId}/onboarding/in-progress`,
    });
  }

  /** REQ-0072：拉取员工可见项目列表（根后端 projects 端点，按 employee 过滤）。 */
  async listProjects(employeeId: string): Promise<Array<{ id: string; name: string; slug?: string }>> {
    const result = await this.callApi({
      system: 'Projects',
      errorCode: 'projects_api_request_failed',
      method: 'GET',
      endpoint: '/projects',
      url: `${this.backendBaseUrl}/projects`,
      context: { actorId: employeeId },
    });
    return Array.isArray(result) ? result : [];
  }

  /**
   * REQ-0262：拉取项目详情（含 adminIds / memberIds）。
   * 传入 employeeId 时以签名员工上下文调用，由根后端 `GET /projects/:id` 做成员访问校验；
   * 非项目成员会被拒绝（403）。
   */
  async getProject(projectId: string, employeeId?: string): Promise<ProjectResponse> {
    return this.callApi({
      system: 'Projects',
      errorCode: 'projects_api_request_failed',
      method: 'GET',
      endpoint: `/projects/${projectId}`,
      url: `${this.backendBaseUrl}/projects/${projectId}`,
      context: employeeId ? { actorId: employeeId } : undefined,
    });
  }

  /** REQ-0239：拉取员工可见项目的 botAuthKey（root backend 内部端点，仅签名上下文可见）。 */
  async listProjectSecrets(employeeId: string): Promise<Array<{ id: string; botAuthKey: string }>> {
    const result = await this.callApi({
      system: 'Projects',
      errorCode: 'projects_bot_auth_keys_api_request_failed',
      method: 'GET',
      endpoint: '/projects/bot-auth-keys',
      url: `${this.backendBaseUrl}/projects/bot-auth-keys`,
      context: { actorId: employeeId },
    });
    return Array.isArray(result) ? result : [];
  }

  /** PLAN-0294 / REQ-0255：按项目原子分配 plan/requirement/task 编号（root backend projects 计数器端点）。 */
  async reserveNumber(
    projectId: string,
    body: { kind: 'plan' | 'requirement' | 'task'; count?: number; init?: number },
  ): Promise<any> {
    return this.callApi({
      system: 'Projects',
      errorCode: 'projects_reserve_number_api_request_failed',
      method: 'POST',
      endpoint: `/${projectId}/reserve-number`,
      url: `${this.backendBaseUrl}/projects/${projectId}/reserve-number`,
      body,
    });
  }

  /** REQ-011：读取员工 onboarding 状态；无记录返回 null。 */
  async getEmployeeOnboarding(employeeId: string): Promise<{ status?: string } | null> {
    let result: any;
    try {
      result = await this.callApi({
        system: 'EmployeeOnboarding',
        errorCode: 'employee_onboarding_api_request_failed',
        method: 'GET',
        endpoint: `/${employeeId}/onboarding`,
        url: `${this.backendBaseUrl}/employees/${employeeId}/onboarding`,
      });
    } catch {
      return null;
    }
    if (result && typeof result === 'object' && typeof result.status === 'string') {
      return { status: result.status };
    }
    const inner = result && typeof result === 'object' ? (result as any).data : undefined;
    if (inner && typeof inner === 'object' && typeof inner.status === 'string') {
      return { status: inner.status };
    }
    return null;
  }

  private async callApi(args: {
    system: string;
    errorCode: string;
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    endpoint: string;
    url: string;
    body?: any;
    context?: { actorId?: string; actorRole?: string; originSessionId?: string };
  }): Promise<any> {
    try {
      const response = await axios.request({
        method: args.method,
        url: args.url,
        headers: this.buildSignedHeaders(args.context),
        data: args.body,
        timeout: Number(process.env.AGENTS_EXEC_TIMEOUT_MS || 120000),
      });
      return unwrapResponseEnvelope(response.data);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const statusText = error.response?.statusText;
        const responseSummary = this.summarizeApiErrorBody(error.response?.data);
        this.logger.error(
          `${args.system} API request failed: ${args.method} ${args.endpoint}, status=${status || 'unknown'}${
            statusText ? ` ${statusText}` : ''
          }, response=${responseSummary}`,
        );
        throw new Error(
          `${args.errorCode}: ${args.method} ${args.endpoint} returned ${status || 'unknown'}; response=${responseSummary}`,
        );
      }
      throw error;
    }
  }

  private summarizeApiErrorBody(body: unknown): string {
    if (body === undefined || body === null) {
      return 'empty';
    }
    const maxLen = 800;
    let text: string;
    if (typeof body === 'string') {
      text = body;
    } else {
      try {
        text = JSON.stringify(body);
      } catch {
        text = String(body);
      }
    }
    return text.length > maxLen ? `${text.slice(0, maxLen)}...` : text;
  }
}
