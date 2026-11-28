import { Injectable, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Department, DepartmentDocument } from '../../shared/schemas/department.schema';
import { v4 as uuidv4 } from 'uuid';

export interface CreateDepartmentDto {
  name: string;
  description?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  description?: string;
}

@Injectable()
export class DepartmentService {
  constructor(
    @InjectModel(Department.name) private departmentModel: Model<DepartmentDocument>,
  ) {}

  async list(): Promise<Department[]> {
    return this.departmentModel.find().sort({ name: 1 }).lean().exec();
  }

  async create(dto: CreateDepartmentDto): Promise<Department> {
    const name = String(dto?.name || '').trim();
    if (!name) {
      throw new ConflictException('部门名称不能为空');
    }

    const existing = await this.departmentModel.findOne({ name }).exec();
    if (existing) {
      throw new ConflictException('部门名称已存在');
    }

    const department = new this.departmentModel({
      id: uuidv4(),
      name,
      description: dto?.description?.trim() || undefined,
    });
    return department.save();
  }

  async update(id: string, dto: UpdateDepartmentDto): Promise<Department | null> {
    const existing = await this.departmentModel.findOne({ id }).exec();
    if (!existing) {
      return null;
    }

    if (dto.name !== undefined) {
      const name = String(dto.name).trim();
      if (!name) {
        throw new ConflictException('部门名称不能为空');
      }
      if (name !== existing.name) {
        const duplicate = await this.departmentModel.findOne({ name, id: { $ne: id } }).exec();
        if (duplicate) {
          throw new ConflictException('部门名称已存在');
        }
      }
      existing.name = name;
    }

    if (dto.description !== undefined) {
      existing.description = dto.description?.trim() || undefined;
    }

    return existing.save();
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.departmentModel.findOneAndDelete({ id }).exec();
    return !!result;
  }
}
