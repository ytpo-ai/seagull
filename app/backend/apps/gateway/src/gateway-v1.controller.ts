import { All, Controller, Req, Res } from '@nestjs/common';
import { GatewayProxyService } from './gateway-proxy.service';

/**
 * 外部 agent 接入通道（`/v1/*`，OpenAI-compatible 端点）。
 * 不走 GatewayAuthGuard——鉴权由 agents 服务的 Agent API Key 完成。
 */
@Controller('v1')
export class GatewayV1Controller {
  constructor(private readonly proxyService: GatewayProxyService) {}

  @All('*')
  async proxy(@Req() req: any, @Res() res: any): Promise<void> {
    await this.proxyService.forward(req, res);
  }
}
