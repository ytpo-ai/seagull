import { Controller, Get, Post, Put, Delete, Body, Param } from '@nestjs/common';
import { DepartmentService, CreateDepartmentDto, UpdateDepartmentDto } from './department.service';

@Controller('departments')
export class DepartmentController {
  constructor(private readonly departmentService: DepartmentService) {}

  @Get()
  async list() {
    return { success: true, data: await this.departmentService.list() };
  }

  @Post()
  async create(@Body() dto: CreateDepartmentDto) {
    const department = await this.departmentService.create(dto);
    return { success: true, data: department, message: '部门创建成功' };
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateDepartmentDto) {
    const department = await this.departmentService.update(id, dto);
    if (!department) {
      return { success: false, message: '部门不存在' };
    }
    return { success: true, data: department, message: '部门更新成功' };
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const success = await this.departmentService.remove(id);
    return { success, message: success ? '部门删除成功' : '部门不存在' };
  }
}
