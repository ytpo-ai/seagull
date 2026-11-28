import api from '../lib/axios';

export interface Department {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateDepartmentDto {
  name: string;
  description?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  description?: string;
}

class DepartmentService {
  async list(): Promise<Department[]> {
    const response = await api.get('/departments');
    return response.data;
  }

  async create(data: CreateDepartmentDto): Promise<Department> {
    const response = await api.post('/departments', data);
    return response.data;
  }

  async update(id: string, data: UpdateDepartmentDto): Promise<Department> {
    const response = await api.put(`/departments/${id}`, data);
    return response.data;
  }

  async remove(id: string): Promise<void> {
    await api.delete(`/departments/${id}`);
  }
}

export const departmentService = new DepartmentService();
export default departmentService;
