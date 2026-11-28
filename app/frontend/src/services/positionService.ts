import api from '../lib/axios';

export interface Position {
  id: string;
  name: string;
  code: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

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

class PositionService {
  async list(): Promise<Position[]> {
    const response = await api.get('/positions');
    return response.data;
  }

  async create(data: CreatePositionDto): Promise<Position> {
    const response = await api.post('/positions', data);
    return response.data;
  }

  async update(id: string, data: UpdatePositionDto): Promise<Position> {
    const response = await api.put(`/positions/${id}`, data);
    return response.data;
  }

  async remove(id: string): Promise<void> {
    await api.delete(`/positions/${id}`);
  }
}

export const positionService = new PositionService();
export default positionService;
