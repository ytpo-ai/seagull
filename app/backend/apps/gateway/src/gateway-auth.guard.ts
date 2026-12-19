import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { verifyEmployeeToken } from '@libs/auth';
import { GatewayUserContext } from '@libs/contracts';
import { Model } from 'mongoose';
import * as crypto from 'crypto';
import { Employee, EmployeeDocument } from '../../../src/shared/schemas/employee.schema';
import {
  ProjectApiKey,
  ProjectApiKeyDocument,
} from '../../../src/shared/schemas/project-api-key.schema';

type PublicRouteRule = {
  path: string;
  method?: string;
};

/** Project API Key 前缀标识 */
const PROJECT_API_KEY_PREFIX = 'sk-proj-';

/** Agent（bot）API Key 前缀标识（REQ-0167：透传给 agents 解析，网关不挂 DB 模型） */
const AGENT_API_KEY_PREFIX = 'sk-agent-';

/** Connector 客户端密钥前缀（sk-connector-*）：relay 转发（x-seagull-relayed）鉴权由 agents 解析，网关不挂 DB 模型 */
const CONNECTOR_CLIENT_KEY_PREFIX = 'sk-connector-';

const PUBLIC_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/login/mfa',
  '/api/auth/invite-login',
  '/api/auth/reset-password/set',
  '/api/auth/verify',
  '/api/auth/refresh',
  '/api/invitations/validate',
  '/api/health',
]);

/** 公开路径前缀：系统启动引导（bootstrap）API 在登录前即可访问。 */
const PUBLIC_PATH_PREFIXES = ['/api/bootstrap/'];

const PUBLIC_ROUTE_RULES: PublicRouteRule[] = [
  { path: '/api/life-script/upload' },
  { path: '/api/life-script/submissions', method: 'POST' },
];

@Injectable()
export class GatewayAuthGuard implements CanActivate {
  private readonly logger = new Logger(GatewayAuthGuard.name);

  constructor(
    @InjectModel(Employee.name)
    private readonly employeeModel: Model<EmployeeDocument>,
    @InjectModel(ProjectApiKey.name)
    private readonly projectApiKeyModel: Model<ProjectApiKeyDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const path = req.originalUrl?.split('?')[0] || req.url;
    const method = String(req.method || 'GET').toUpperCase();

    if (this.isPublicPath(path, method)) {
      return true;
    }

    // 提取 Bearer token（支持 header 或 query param）
    const token = this.extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    // Project API Key 认证（sk-proj- 前缀）
    if (token.startsWith(PROJECT_API_KEY_PREFIX)) {
      return this.authenticateByProjectApiKey(req, token);
    }

    // Agent（bot）API Key 透传（sk-agent- 前缀，REQ-0167）
    if (token.startsWith(AGENT_API_KEY_PREFIX)) {
      return this.authenticateByAgentApiKeyPassthrough(req);
    }

    // Connector 客户端密钥透传（sk-connector- 前缀）：relay 转发 MCP（x-seagull-relayed）鉴权由 agents 的 `resolveClientByKey` 完成
    if (token.startsWith(CONNECTOR_CLIENT_KEY_PREFIX)) {
      return this.authenticateByConnectorKeyPassthrough(req);
    }

    // 员工 JWT 认证
    return this.authenticateByEmployeeJwt(req, token, path, method);
  }

  // ==================== Agent（bot）API Key 透传 ====================

  /**
   * 网关不解析 bot key（避免网关挂 agent_api_keys DB 模型），
   * 仅透传 Bearer 给下游 agents 服务，由 `resolveAgentByKey` 解析。
   */
  private authenticateByAgentApiKeyPassthrough(req: any): boolean {
    (req as any).agentApiKeyContext = {
      authMode: 'agent-api-key',
    };

    req.userContext = {
      employeeId: 'agent-key:passthrough',
      role: 'agent-api-key',
      issuedAt: Date.now(),
      expiresAt: Date.now() + 3600 * 1000, // 1 小时有效
    } as GatewayUserContext;

    this.logger.log('Agent API Key passthrough to agents service');
    return true;
  }

  // ==================== Connector 客户端密钥透传 ====================

  /**
   * 网关不解析 connector key（避免网关挂 connector_client DB 模型），
   * 仅透传 Bearer 给下游 agents 服务，由 `resolveClientByKey` 解析员工身份。
   */
  private authenticateByConnectorKeyPassthrough(req: any): boolean {
    (req as any).connectorKeyContext = {
      authMode: 'connector-key',
    };

    req.userContext = {
      employeeId: 'connector-key:passthrough',
      role: 'connector-key',
      issuedAt: Date.now(),
      expiresAt: Date.now() + 3600 * 1000, // 1 小时有效
    } as GatewayUserContext;

    this.logger.log('Connector key passthrough to agents service');
    return true;
  }

  // ==================== Project API Key 认证 ====================

  private async authenticateByProjectApiKey(
    req: any,
    rawKey: string,
  ): Promise<boolean> {
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    const apiKey = await this.projectApiKeyModel
      .findOne({ keyHash, isActive: true })
      .exec();

    if (!apiKey) {
      this.logger.warn(`Project API Key auth failed: invalid or inactive key`);
      throw new UnauthorizedException('Invalid Project API Key');
    }

    // 更新最后使用时间（异步，不阻塞认证）
    this.projectApiKeyModel
      .updateOne({ _id: apiKey._id }, { lastUsedAt: new Date() })
      .exec()
      .catch((err) =>
        this.logger.warn(`Failed to update API Key usage time: ${err.message}`),
      );

    const userContext: GatewayUserContext = {
      employeeId: `proj-key:${apiKey.id}`,
      role: 'project-api-key',
      issuedAt: Date.now(),
      expiresAt: Date.now() + 3600 * 1000, // 1 小时有效
    };

    // 附加项目 Key 上下文到 request，供 Proxy 和下游服务使用
    (req as any).projectApiKeyContext = {
      authMode: 'project-api-key',
      projectId: apiKey.projectId,
      allowedAgentIds: apiKey.agentIds || [],
      keyId: apiKey.id,
      keyName: apiKey.name,
    };

    req.userContext = userContext;

    this.logger.log(
      `Project API Key authenticated: key=${apiKey.name} project=${apiKey.projectId} agentIds=${apiKey.agentIds?.length || 'all'}`,
    );
    return true;
  }

  // ==================== 员工 JWT 认证 ====================

  private async authenticateByEmployeeJwt(
    req: any,
    token: string,
    path: string,
    method: string,
  ): Promise<boolean> {
    const secret = process.env.JWT_SECRET || 'your-secret-key';
    const payload = verifyEmployeeToken(token, secret);
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const employee = await this.employeeModel
      .findOne({ id: payload.employeeId })
      .select({ role: 1, tier: 1 })
      .lean()
      .exec();

    if (this.isAdminMutation(path, method) && !this.isAdminEmployee(employee)) {
      throw new ForbiddenException('仅管理员可执行此操作');
    }

    const userContext: GatewayUserContext = {
      employeeId: payload.employeeId,
      email: payload.email,
      role: String(employee?.role || ''),
      issuedAt: Date.now(),
      expiresAt: payload.exp,
    };

    req.userContext = userContext;
    return true;
  }

  private isAdminEmployee(employee: { role?: string; tier?: string } | null): boolean {
    if (!employee) {
      return false;
    }
    if (employee.tier === 'admin') {
      return true;
    }
    return ['founder', 'co_founder', 'ceo', 'cto'].includes(String(employee.role || ''));
  }

  /** 团队管理相关写操作（增删改）需管理员权限；GET 与其它只读接口不受限。 */
  private isAdminMutation(path: string, method: string): boolean {
    if (method === 'GET') {
      return false;
    }
    if (path === '/api/employees' && method === 'POST') return true;
    if (/^\/api\/employees\/[^/]+$/.test(path) && ['PUT', 'DELETE'].includes(method)) return true;
    if (path === '/api/departments' && method === 'POST') return true;
    if (/^\/api\/departments\/[^/]+$/.test(path) && ['PUT', 'DELETE'].includes(method)) return true;
    if (path === '/api/positions' && method === 'POST') return true;
    if (/^\/api\/positions\/[^/]+$/.test(path) && ['PUT', 'DELETE'].includes(method)) return true;
    if (path === '/api/invitations' && method === 'POST') return true;
    if (/^\/api\/invitations\/[^/]+\/(cancel|resend)$/.test(path) && method === 'POST') return true;
    if (path === '/api/auth/reset-password/request' && method === 'POST') return true;
    if (path === '/api/system-settings' && ['POST', 'PUT'].includes(method)) return true;
    return false;
  }

  // ==================== 辅助方法 ====================

  private isPublicPath(path: string, method: string): boolean {
    if (PUBLIC_PATHS.has(path)) {
      return true;
    }

    if (PUBLIC_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return true;
    }

    return PUBLIC_ROUTE_RULES.some((rule) => {
      if (rule.path !== path) {
        return false;
      }
      if (!rule.method) {
        return true;
      }
      return rule.method === method;
    });
  }

  private extractBearerToken(req: any): string {
    const authHeader = req.headers.authorization as string | undefined;
    const queryToken = String(req.query?.access_token || '').trim();

    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }

    return queryToken;
  }
}
