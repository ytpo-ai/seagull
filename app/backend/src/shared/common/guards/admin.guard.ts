import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Employee, EmployeeDocument } from '../../schemas/employee.schema';
import { verifyToken, getJwtSecret } from '../../utils/jwt.util';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @InjectModel(Employee.name) private readonly employeeModel: Model<EmployeeDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request?.headers?.authorization as string | undefined;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('未登录或登录已过期');
    }

    const token = authHeader.replace('Bearer ', '');
    const decoded = verifyToken(token, getJwtSecret());
    if (!decoded || !decoded.employeeId) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    const employee = await this.employeeModel.findOne({ id: decoded.employeeId }).lean().exec();
    if (!employee) {
      throw new UnauthorizedException('Token已过期或无效');
    }

    if (employee.tier !== 'admin') {
      throw new ForbiddenException('仅管理员可执行此操作');
    }

    return true;
  }
}
