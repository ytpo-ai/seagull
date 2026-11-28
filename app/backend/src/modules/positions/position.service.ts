import { Injectable, Logger, ConflictException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Position, PositionDocument } from '../../shared/schemas/position.schema';
import { v4 as uuidv4 } from 'uuid';

export interface CreatePositionDto {
  name: string;
  code?: string;
  description?: string;
}

export interface UpdatePositionDto {
  name?: string;
  code?: string;
  description?: string;
}

/** 初始岗位种子：沿用历史 8 个岗位 slug，保证专属助理岗位继承不中断。 */
const DEFAULT_POSITIONS: Array<{ name: string; code: string }> = [
  { name: '管理层', code: 'management' },
  { name: '产品', code: 'product' },
  { name: '研发', code: 'engineering' },
  { name: '设计', code: 'design' },
  { name: '运营', code: 'operations' },
  { name: '市场', code: 'marketing' },
  { name: '人事行政', code: 'hr_admin' },
  { name: '财务', code: 'finance' },
];

function slugify(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

@Injectable()
export class PositionService implements OnModuleInit {
  private readonly logger = new Logger(PositionService.name);

  constructor(
    @InjectModel(Position.name) private positionModel: Model<PositionDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedDefaultPositions();
  }

  private async seedDefaultPositions(): Promise<void> {
    try {
      const count = await this.positionModel.estimatedDocumentCount().exec();
      if (count > 0) {
        return;
      }
      await this.positionModel.insertMany(
        DEFAULT_POSITIONS.map((p) => ({ id: uuidv4(), name: p.name, code: p.code })),
      );
      this.logger.log(`Seeded ${DEFAULT_POSITIONS.length} default positions`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Failed to seed default positions: ${message}`);
    }
  }

  async list(): Promise<Position[]> {
    return this.positionModel.find().sort({ name: 1 }).lean().exec();
  }

  async create(dto: CreatePositionDto): Promise<Position> {
    const name = String(dto?.name || '').trim();
    if (!name) {
      throw new ConflictException('岗位名称不能为空');
    }
    const code = String(dto?.code || '').trim() || slugify(name) || uuidv4();

    const existing = await this.positionModel.findOne({
      $or: [{ name }, { code }],
    }).exec();
    if (existing) {
      throw new ConflictException('岗位名称或编码已存在');
    }

    const position = new this.positionModel({
      id: uuidv4(),
      name,
      code,
      description: dto?.description?.trim() || undefined,
    });
    return position.save();
  }

  async update(id: string, dto: UpdatePositionDto): Promise<Position | null> {
    const existing = await this.positionModel.findOne({ id }).exec();
    if (!existing) {
      return null;
    }

    if (dto.name !== undefined) {
      const name = String(dto.name).trim();
      if (!name) {
        throw new ConflictException('岗位名称不能为空');
      }
      if (name !== existing.name) {
        const duplicate = await this.positionModel.findOne({ name, id: { $ne: id } }).exec();
        if (duplicate) {
          throw new ConflictException('岗位名称已存在');
        }
      }
      existing.name = name;
    }

    if (dto.code !== undefined) {
      const code = String(dto.code).trim() || slugify(existing.name) || uuidv4();
      if (code !== existing.code) {
        const duplicate = await this.positionModel.findOne({ code, id: { $ne: id } }).exec();
        if (duplicate) {
          throw new ConflictException('岗位编码已存在');
        }
      }
      existing.code = code;
    }

    if (dto.description !== undefined) {
      existing.description = dto.description?.trim() || undefined;
    }

    return existing.save();
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.positionModel.findOneAndDelete({ id }).exec();
    return !!result;
  }
}
