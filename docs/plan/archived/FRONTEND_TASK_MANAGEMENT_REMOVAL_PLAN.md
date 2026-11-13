> ⚠️ 已废弃（archived）：本文档对应功能模块已于 2026-10-28 随提交 `5abf242`（remove EI/orchestration/discussion/skill-market/ui-management modules）删除，仅供归档追溯，不再作为当前实现依据。

# Frontend Task Management Removal Plan

## Scope
- Remove the Task Management page and related frontend functionality.
- Ensure task creation/management is only available through plan orchestration.
- Clean up routes, navigation entries, components, hooks, and API usage tied to task management.

## Steps
1. Locate Task Management routes, pages, and navigation entries in the frontend.
2. Remove the Task Management page and any dedicated task management UI or forms.
3. Delete or detach related hooks, state, and API calls used only by Task Management.
4. Update navigation/labels to direct users to plan orchestration for task management.
5. Verify any user-facing docs or README references and update if needed.

## Impact
- Frontend: routes, navigation, and UI components.
- API usage: remove frontend calls that are no longer needed.
- Docs: adjust any references to Task Management if present.

## Risks & Dependencies
- Ensure no other pages depend on Task Management components or routes.
- Confirm plan orchestration already supports required task management flows.
