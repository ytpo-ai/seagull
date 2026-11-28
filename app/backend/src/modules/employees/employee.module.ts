import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Employee, EmployeeSchema } from '../../shared/schemas/employee.schema';
import { EmployeeOnboarding, EmployeeOnboardingSchema } from '../../shared/schemas/employee-onboarding.schema';
import { Position, PositionSchema } from '../../shared/schemas/position.schema';
import { EmployeeService } from './employee.service';
import { EmployeeController } from './employee.controller';
import { AgentClientModule } from '../agents-client/agent-client.module';
import { InvitationModule } from '../invitations/invitation.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Employee.name, schema: EmployeeSchema },
      { name: EmployeeOnboarding.name, schema: EmployeeOnboardingSchema },
      { name: Position.name, schema: PositionSchema },
    ]),
    AgentClientModule,
    InvitationModule,
  ],
  controllers: [EmployeeController],
  providers: [EmployeeService],
  exports: [EmployeeService],
})
export class EmployeeModule {}
