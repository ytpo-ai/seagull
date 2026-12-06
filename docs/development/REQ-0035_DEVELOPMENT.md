# 开发记录：REQ-0035_SEAGULL_AUTO_ASSIGN

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0035_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

落地 D-035 的 Seagull 根后端侧：新增员工自动分配专属助理 + `onboardingStatus` 状态机（新 `employee_onboarding` 集合）。跨 app 的「connector key → in-progress」触发留待下一步。

## 2. 关键发现

- 专属助理概念已存在于根后端 `app/backend/src/modules/employees/`：`Employee.exclusiveAssistantAgentId` 字段 + `createAndBindExclusiveAssistant()`（自动创建 role=`human-exclusive-assistant` 的 agent + 绑定）+ 端点 `POST /employees/:id/exclusive-assistant/auto-create`。
- `createEmployee()` 原先**不自动**触发专属助理创建（需手动调用 auto-create 端点）。

## 3. 代码改动点（根后端 `app/backend/src/`）

| 文件 | 改动 |
|---|---|
| `shared/schemas/employee-onboarding.schema.ts` | 新增 `EmployeeOnboarding` + `OnboardingStatus`（pending/in-progress/done/skipped） |
| `modules/employees/employee.module.ts` | 注册 `EmployeeOnboarding` schema |
| `modules/employees/employee.service.ts` | 注入 onboarding model；`createEmployee` 内 best-effort `provisionOnboarding`（落 pending + 自动专属助理）；新增 `getOnboarding`/`markOnboardingInProgress`/`markOnboardingDone`/`markOnboardingSkipped` |
| `modules/employees/employee.controller.ts` | 新增 4 个 onboarding 端点（GET/`in-progress`/`done`/`skip`） |
| `apps/agents/.../tools/internal-api-client.service.ts` | 新增 `markEmployeeOnboardingInProgress(employeeId)`（agents→root 反向调用） |
| `apps/agents/.../connector-client/connector-client.service.ts` | `register()` 加 key 后 best-effort 触发 onboarding in-progress |
| `apps/agents/.../connectors.module.ts` | 导入 `ToolModule` 提供 `InternalApiClient` |

## 4. 验证

- `jest`（employee + connector-client）：5/5 通过。
- `tsc --noEmit`：0 错误。
- `eslint`（改动文件）：0 错误。

## 5. 待办 / 限制

- 跨 app 触发已实现：`connector-client.register` → 根后端 `onboardingStatus=in-progress`（经 `InternalApiClient`）。
- `provisionOnboarding` 与 in-progress 触发均为 best-effort：失败不阻断主流程，可重试。
