# 开发记录：CONNECTOR_REQ-012_SEAGULL_AUTO_ASSIGN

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

## 4. 验证

- `jest src/modules/employees/employee.service.spec.ts`：1/1 通过。
- `tsc --noEmit`：0 错误。
- `eslint`（改动文件）：0 错误。

## 5. 待办 / 限制

- 跨 app 触发：agents app `connector-client.register`（加 connector key）→ 根后端置 `onboardingStatus=in-progress` 的反向回调，未实现（依赖两 app 通信通道，下一步）。
- `provisionOnboarding` 为 best-effort：专属助理创建失败不阻断开户，可通过既有 auto-create 端点重试。
