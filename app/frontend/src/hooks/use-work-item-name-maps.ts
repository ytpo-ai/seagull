import { useCallback, useMemo } from 'react';
import { useQuery } from 'react-query';
import { queryKeys } from '../lib/queryKeys';
import projectService from '../services/projectService';
import { employeeService, EmployeeType } from '../services/employeeService';
import { agentService } from '../services/agentService';
import { skillService } from '../services/skillService';

/**
 * 共享 id → 名称映射（REQ-0277）：供工作列表 / 详情页复用
 * 员工、Bot、项目、技能四个查询与 nameOf* 解析器。
 */
export function useWorkItemNameMaps() {
  const employeeQuery = useQuery(queryKeys.employees.human, () =>
    employeeService.getEmployeesByOrganization({ type: EmployeeType.HUMAN }),
  );
  const agentQuery = useQuery(queryKeys.agents.all, () => agentService.getAgents());
  const projectQuery = useQuery(queryKeys.projects.all, () => projectService.getProjects());
  const skillQuery = useQuery(queryKeys.skills.all, () => skillService.getSkills());

  const employeeNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employeeQuery.data || []) {
      if (emp.id) map.set(emp.id, emp.name || emp.email || emp.id);
    }
    return map;
  }, [employeeQuery.data]);

  const agentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of agentQuery.data || []) {
      if (agent.id) map.set(agent.id, agent.name || agent.id);
    }
    return map;
  }, [agentQuery.data]);

  const projectNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projectQuery.data || []) {
      if (p.id) map.set(p.id, p.name || p.id);
    }
    return map;
  }, [projectQuery.data]);

  const skillNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of skillQuery.data || []) {
      if (s.id) map.set(s.id, s.name || s.slug || s.id);
    }
    return map;
  }, [skillQuery.data]);

  const nameOf = useCallback(
    (employeeId?: string | null) => (employeeId ? employeeNames.get(employeeId) || employeeId : ''),
    [employeeNames],
  );

  const nameOfBot = useCallback(
    (executorId?: string | null) => (executorId ? agentNames.get(executorId) || executorId : ''),
    [agentNames],
  );

  const nameOfProject = useCallback(
    (projectId?: string | null) => (projectId ? projectNames.get(projectId) || projectId : ''),
    [projectNames],
  );

  const nameOfSkill = useCallback(
    (skillId?: string | null) => (skillId ? skillNames.get(skillId) || skillId : ''),
    [skillNames],
  );

  return {
    nameOf,
    nameOfBot,
    nameOfProject,
    nameOfSkill,
    projects: projectQuery.data || [],
    employees: employeeQuery.data || [],
  };
}
