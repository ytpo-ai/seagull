import { Controller, Get, Post, Put, Delete, Body, Param } from '@nestjs/common';
import { PositionService, CreatePositionDto, UpdatePositionDto } from './position.service';

@Controller('positions')
export class PositionController {
  constructor(private readonly positionService: PositionService) {}

  @Get()
  async list() {
    return { success: true, data: await this.positionService.list() };
  }

  @Post()
  async create(@Body() dto: CreatePositionDto) {
    const position = await this.positionService.create(dto);
    return { success: true, data: position, message: '岗位创建成功' };
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdatePositionDto) {
    const position = await this.positionService.update(id, dto);
    if (!position) {
      return { success: false, message: '岗位不存在' };
    }
    return { success: true, data: position, message: '岗位更新成功' };
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const success = await this.positionService.remove(id);
    return { success, message: success ? '岗位删除成功' : '岗位不存在' };
  }
}
