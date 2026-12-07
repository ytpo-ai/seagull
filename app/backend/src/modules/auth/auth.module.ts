import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Employee, EmployeeSchema } from '../../shared/schemas/employee.schema';
import { PasswordReset, PasswordResetSchema } from '../../shared/schemas/password-reset.schema';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { InvitationModule } from '../invitations/invitation.module';
import { EmployeeModule } from '../employees/employee.module';
import { SystemSettingModule } from '../system-settings/system-setting.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Employee.name, schema: EmployeeSchema },
      { name: PasswordReset.name, schema: PasswordResetSchema },
    ]),
    InvitationModule,
    EmployeeModule,
    SystemSettingModule,
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
