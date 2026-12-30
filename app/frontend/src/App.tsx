import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Models from './pages/Models';
import Providers from './pages/Providers';
import Agents from './pages/Agents';
import AgentDetail from './pages/AgentDetail';
import SessionDetailPage from './pages/SessionDetailPage';
import Tools from './pages/Tools';
import ApiKeys from './pages/ApiKeys';
import EmployeeManagement from './pages/EmployeeManagement';
import HRManagement from './pages/HRManagement';
import Meetings from './pages/Meetings';
import Scheduler from './pages/Scheduler';
import Skills from './pages/Skills';
import WorkQueue from './pages/WorkQueue';
import WorkItemDetailPage from './pages/WorkItemDetailPage';
import RockManagement from './pages/RockManagement';
import HrEvaluations from './pages/HrEvaluations';
import OperationLogs from './pages/OperationLogs';
import LlmLogs from './pages/LlmLogs';
import ToolCallLogs from './pages/ToolCallLogs';
import Memos from './pages/Memos';
import MessageCenter from './pages/MessageCenter';
import PersonalCenter from './pages/PersonalCenter';
import SystemSettings from './pages/SystemSettings';
import PromptRegistry from './pages/PromptRegistry';
import PromptRegistryDetail from './pages/PromptRegistryDetail';
import ProjectList from './pages/ProjectList';
import ProjectDetail from './pages/ProjectDetail';
import ProjectForm from './pages/ProjectForm';
import Login from './pages/Login';
import Register from './pages/Register';
import ResetPassword from './pages/ResetPassword';
import Setup from './pages/Setup';
import { authService } from './services/authService';
import { bootstrapService } from './services/bootstrapService';
import { ToastHost } from './components/ToastHost';
import { ConfirmDialogHost } from './components/ConfirmDialogHost';
import './index.css';

// TODO: Continue lazy-loading heavy analytics pages after route-level prefetch is introduced.
const Usage = React.lazy(() => import('./pages/Usage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 60 * 1000,
    },
  },
});

// 受保护的路由组件
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isLoggedIn = authService.isLoggedIn();
  
  if (!isLoggedIn) {
    return <Navigate to="/login" replace />;
  }
  
  return <>{children}</>;
};

// 系统启动初始化门禁：仅「首次启动 uninitialized」进入 Setup 向导；migrating（seed 版本落后）不再阻断，改由导航条升级提示处理。
const BootstrapGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = React.useState<'loading' | 'setup' | 'ready'>('loading');

  React.useEffect(() => {
    bootstrapService
      .getStatus()
      .then((s) => setState(s.status === 'uninitialized' ? 'setup' : 'ready'))
      .catch(() => setState('ready')); // 后端不可用时不阻塞
  }, []);

  if (state === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">加载中…</div>;
  }
  if (state === 'setup') {
    return <Setup onDone={() => window.location.reload()} />;
  }
  return <>{children}</>;
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <BootstrapGate>
        <Routes>
          {/* 公开路由 - 不需要Layout */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/invite" element={<Register />} />
          <Route path="/invite/:code" element={<Register />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/meetings/:meetingId" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
          
          {/* 受保护的路由 - 需要Layout */}
          <Route element={<Layout />}>
            <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/models" element={<ProtectedRoute><Models /></ProtectedRoute>} />
            <Route path="/providers" element={<ProtectedRoute><Providers /></ProtectedRoute>} />
            <Route path="/organization" element={<ProtectedRoute><Navigate to="/" replace /></ProtectedRoute>} />
            <Route path="/agents" element={<ProtectedRoute><Agents /></ProtectedRoute>} />
            <Route path="/agents/:agentId" element={<ProtectedRoute><AgentDetail /></ProtectedRoute>} />
            <Route path="/agents/:agentId/sessions/:sessionId" element={<ProtectedRoute><SessionDetailPage /></ProtectedRoute>} />
            <Route path="/tools" element={<ProtectedRoute><Tools /></ProtectedRoute>} />
            <Route path="/api-keys" element={<ProtectedRoute><ApiKeys /></ProtectedRoute>} />
            <Route
              path="/usage"
              element={
                <ProtectedRoute>
                  <React.Suspense fallback={<div className="p-6 text-sm text-gray-500">加载中...</div>}>
                    <Usage />
                  </React.Suspense>
                </ProtectedRoute>
              }
            />
            <Route path="/hr" element={<ProtectedRoute><EmployeeManagement /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute><HRManagement /></ProtectedRoute>} />
            <Route path="/governance" element={<ProtectedRoute><Navigate to="/" replace /></ProtectedRoute>} />
            <Route path="/meetings" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
            <Route path="/scheduler" element={<ProtectedRoute><Scheduler /></ProtectedRoute>} />
            <Route path="/prompt-registry" element={<ProtectedRoute><PromptRegistry /></ProtectedRoute>} />
            <Route path="/prompt-registry/templates/:templateId" element={<ProtectedRoute><PromptRegistryDetail /></ProtectedRoute>} />
            <Route path="/skills" element={<ProtectedRoute><Skills /></ProtectedRoute>} />
            <Route path="/work-queue" element={<ProtectedRoute><WorkQueue /></ProtectedRoute>} />
            <Route path="/work-queue/:id" element={<ProtectedRoute><WorkItemDetailPage /></ProtectedRoute>} />
            <Route path="/rock-management" element={<ProtectedRoute><RockManagement /></ProtectedRoute>} />
            <Route path="/hr-evaluations" element={<ProtectedRoute><HrEvaluations /></ProtectedRoute>} />
            <Route path="/operation-logs" element={<ProtectedRoute><OperationLogs /></ProtectedRoute>} />
            <Route path="/llm-logs" element={<ProtectedRoute><LlmLogs /></ProtectedRoute>} />
            <Route path="/tool-call-logs" element={<ProtectedRoute><ToolCallLogs /></ProtectedRoute>} />
            <Route path="/memos" element={<ProtectedRoute><Memos /></ProtectedRoute>} />
            <Route path="/projects" element={<ProtectedRoute><ProjectList /></ProtectedRoute>} />
            <Route path="/projects/new" element={<ProtectedRoute><ProjectForm /></ProtectedRoute>} />
            <Route path="/projects/:id" element={<ProtectedRoute><ProjectDetail /></ProtectedRoute>} />
            <Route path="/projects/:id/edit" element={<ProtectedRoute><ProjectForm /></ProtectedRoute>} />
            <Route path="/message-center" element={<ProtectedRoute><MessageCenter /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><PersonalCenter /></ProtectedRoute>} />
            <Route path="/system-settings" element={<ProtectedRoute><SystemSettings /></ProtectedRoute>} />
            <Route path="/engineering-intelligence" element={<Navigate to="/ei" replace />} />
            <Route path="/engineering-intelligence/*" element={<Navigate to="/ei" replace />} />
          </Route>
        </Routes>
        <ToastHost />
        <ConfirmDialogHost />
        </BootstrapGate>
      </Router>
    </QueryClientProvider>
  );
}

export default App;
