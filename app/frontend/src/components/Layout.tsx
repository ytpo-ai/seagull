import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  HomeIcon,
  UserGroupIcon,
  Squares2X2Icon,
  CommandLineIcon,
  FolderIcon,
  IdentificationIcon,
  VideoCameraIcon,
  // ChatBubbleLeftRightIcon,
  WrenchScrewdriverIcon,
  CpuChipIcon,
  KeyIcon,
  ShieldCheckIcon,
  // CodeBracketIcon,
  BoltIcon,
  DocumentTextIcon,
  // PresentationChartLineIcon,
  BookOpenIcon,
  ClockIcon,
  ChartBarIcon,
  CircleStackIcon,
  QueueListIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  BellIcon,
  EnvelopeOpenIcon,
  GlobeAltIcon,
  ComputerDesktopIcon,
  Cog6ToothIcon,
} from '@heroicons/react/24/outline';
import { authService } from '../services/authService';
import { systemSettingService } from '../services/systemSettingService';
import { QRCodeSVG } from 'qrcode.react';
import { employeeService, EmployeeType } from '../services/employeeService';
import {
  messageCenterService,
  MessageCenterItem,
  MESSAGE_CENTER_UPDATED_EVENT,
  MessageCenterUpdatedDetail,
} from '../services/messageCenterService';
import { wsService } from '../services/wsService';
import { validatePasswordStrength, generateRandomPassword } from '../lib/password';
import SeedUpgradeNotice from './SeedUpgradeNotice';
import { toast } from '../stores/toastStore';

type NavigationItem = {
  name: string;
  href?: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
};

type NavigationGroup = {
  name: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  items: NavigationItem[];
};

const topLevelNavigation = [
  { name: '概览', href: '/', icon: HomeIcon },
  { name: '项目', href: '/projects', icon: FolderIcon },
  { name: '工作', href: '/work-queue', icon: QueueListIcon },
  { name: '会议室', href: '/meetings', icon: VideoCameraIcon },
];

const groupedNavigation: NavigationGroup[] = [
  {
    name: '智能体管理',
    icon: Squares2X2Icon,
    items: [
      { name: 'Bot', href: '/agents', icon: CommandLineIcon },
      { name: 'Role', href: '/roles', icon: IdentificationIcon },
      { name: 'Skill', href: '/skills', icon: BoltIcon },
      { name: 'Tools', href: '/tools', icon: WrenchScrewdriverIcon },
      { name: 'LLM', href: '/models', icon: CpuChipIcon },
      { name: 'Channel', href: '/providers', icon: GlobeAltIcon },
      { name: 'Prompt', href: '/prompt-registry', icon: DocumentTextIcon },
      { name: 'Memory', href: '/memos', icon: BookOpenIcon },
    ],
  },
  // {
  //   name: '研发智能',
  //   icon: SparklesIcon,
  //   items: [
  //     { name: '项目管理', href: '/ei', icon: FolderIcon },
  //     { name: '工程统计', href: '/ei/statistics', icon: ChartBarIcon },
  //     { name: '需求管理', href: '/ei/requirements', icon: ClipboardDocumentListIcon },
  //     { name: '需求看板', href: '/ei/board', icon: PresentationChartLineIcon },
  //     { name: 'Opencode', href: '/rd-conversation', icon: CodeBracketIcon },
  //   ],
  // },
  {
    name: '系统管理',
    icon: ShieldCheckIcon,
    items: [
      // { name: 'UI管理', href: '/ui-management', icon: Squares2X2Icon },
      { name: '消息中心', href: '/message-center', icon: BellIcon },
      { name: '定时服务', href: '/scheduler', icon: ClockIcon },
      { name: 'API密钥', href: '/api-keys', icon: KeyIcon },
      { name: '团队管理', href: '/hr', icon: UserGroupIcon },
      { name: '绩效统计', href: '/hr-evaluations', icon: ChartBarIcon },
      { name: '系统设置', href: '/system-settings', icon: Cog6ToothIcon },
    ],
  },
  {
    name: '数据状态',
    icon: CircleStackIcon,
    items: [
      { name: '用量与计费', href: '/usage', icon: ChartBarIcon },
      { name: '日志查询', href: '/operation-logs', icon: DocumentTextIcon },
      { name: 'LLM 日志', href: '/llm-logs', icon: CpuChipIcon },
      { name: '工具调用日志', href: '/tool-call-logs', icon: WrenchScrewdriverIcon },
      { name: 'Rock端', href: '/rock-management', icon: ComputerDesktopIcon },
    ],
  },
];

const ASSISTANT_BINDING_SKIP_KEY = 'assistant_binding_skip_user_id';

const isAdminUser = (user: any): boolean => {
  if (!user) return false;
  if (user.tier === 'admin') return true;
  return ['founder', 'co_founder', 'ceo', 'cto'].includes(String(user.role || ''));
};

const GeneratePasswordButton: React.FC<{ onGenerate: (password: string) => void }> = ({ onGenerate }) => {
  const [copied, setCopied] = useState(false);

  const handleGenerate = () => {
    const password = generateRandomPassword();
    onGenerate(password);
    void navigator.clipboard.writeText(password);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleGenerate}
      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
    >
      <KeyIcon className="h-3.5 w-3.5" />
      {copied ? '已复制随机密码' : '生成随机密码'}
    </button>
  );
};

const Layout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [currentEmployee, setCurrentEmployee] = useState<any>(null);
  const [checkingAssistant, setCheckingAssistant] = useState(false);
  const [creatingAssistant, setCreatingAssistant] = useState(false);
  const [assistantError, setAssistantError] = useState('');
  const [assistantBindingSkipped, setAssistantBindingSkipped] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isMessageDrawerOpen, setIsMessageDrawerOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState<MessageCenterItem[]>([]);
  const [loadingUnreadMessages, setLoadingUnreadMessages] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [generatingFeishuBindToken, setGeneratingFeishuBindToken] = useState(false);
  const [feishuBindCommand, setFeishuBindCommand] = useState('');
  const [feishuBindExpiresIn, setFeishuBindExpiresIn] = useState(0);
  const [isFeishuBindDialogOpen, setIsFeishuBindDialogOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [changePasswordForm, setChangePasswordForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });
  const [changePasswordLoading, setChangePasswordLoading] = useState(false);
  const [changePasswordError, setChangePasswordError] = useState('');
  const [changePasswordSuccess, setChangePasswordSuccess] = useState(false);
  const [initialPasswordForm, setInitialPasswordForm] = useState({ password: '', confirmPassword: '' });
  const [initialPasswordLoading, setInitialPasswordLoading] = useState(false);
  const [initialPasswordError, setInitialPasswordError] = useState('');
  const [requireMfa, setRequireMfa] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaBindingLoading, setMfaBindingLoading] = useState(false);
  const [mfaBindingError, setMfaBindingError] = useState('');
  const userMenuRef = useRef<HTMLDivElement>(null);

  // 点击用户菜单外部区域时收起菜单
  useEffect(() => {
    if (!isUserMenuOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (target && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isUserMenuOpen]);

  const handleInitialPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInitialPasswordError('');

    if (initialPasswordForm.password !== initialPasswordForm.confirmPassword) {
      setInitialPasswordError('两次输入的密码不一致');
      return;
    }
    const strengthError = validatePasswordStrength(initialPasswordForm.password);
    if (strengthError) {
      setInitialPasswordError(strengthError);
      return;
    }

    setInitialPasswordLoading(true);
    try {
      await authService.setInitialPassword(initialPasswordForm.password);
      setInitialPasswordForm({ password: '', confirmPassword: '' });
      // 刷新当前用户画像，解除阻塞（passwordSet 变为 true）。
      const user = await authService.getCurrentUser();
      setCurrentUser(user);
    } catch (err: any) {
      setInitialPasswordError(err?.response?.data?.message || '设置密码失败，请稍后重试');
    } finally {
      setInitialPasswordLoading(false);
    }
  };

  useEffect(() => {
    const loadCurrentUserAndEmployee = async () => {
      const user = await authService.getCurrentUser();
      setCurrentUser(user);

      systemSettingService
        .getSystemSettings()
        .then((s) => setRequireMfa(!!s.requireMfa))
        .catch(() => {
          // ignore：系统设置不可用时不做强制绑定拦截
        });

      if (user?.id) {
        setAssistantBindingSkipped(sessionStorage.getItem(ASSISTANT_BINDING_SKIP_KEY) === user.id);
      } else {
        setAssistantBindingSkipped(false);
      }

      if (!user?.id) {
        setCurrentEmployee(null);
        return;
      }

      setCheckingAssistant(true);
      try {
        const employee = await employeeService.getEmployee(user.id);
        setCurrentEmployee(employee || null);
      } catch {
        setCurrentEmployee(null);
      } finally {
        setCheckingAssistant(false);
      }
    };

    void loadCurrentUserAndEmployee();
  }, []);

  const refreshUnreadCount = async () => {
    if (!currentUser?.id) {
      setUnreadCount(0);
      return;
    }

    try {
      const count = await messageCenterService.getUnreadCount();
      setUnreadCount(count);
    } catch {
      setUnreadCount(0);
    }
  };

  const loadUnreadMessages = async () => {
    setLoadingUnreadMessages(true);
    try {
      const result = await messageCenterService.listMessages({ page: 1, pageSize: 100, isRead: false });
      setUnreadMessages(result.items || []);
      setUnreadCount(result.unreadCount || 0);
    } catch {
      setUnreadMessages([]);
    } finally {
      setLoadingUnreadMessages(false);
    }
  };

  useEffect(() => {
    if (!currentUser?.id) {
      return;
    }

    void refreshUnreadCount();

    const onFocus = () => {
      void refreshUnreadCount();
    };

    const onMessageCenterUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<MessageCenterUpdatedDetail>;
      if (typeof customEvent?.detail?.unreadCount === 'number') {
        setUnreadCount(customEvent.detail.unreadCount);
      } else {
        void refreshUnreadCount();
      }
      if (isMessageDrawerOpen) {
        void loadUnreadMessages();
      }
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener(MESSAGE_CENTER_UPDATED_EVENT, onMessageCenterUpdated);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener(MESSAGE_CENTER_UPDATED_EVENT, onMessageCenterUpdated);
    };
  }, [currentUser?.id, isMessageDrawerOpen]);

  useEffect(() => {
    if (!currentUser?.id) {
      return;
    }

    const unsubscribe = wsService.subscribe(`ws:user:${currentUser.id}`, (raw) => {
      try {
        const envelope = JSON.parse(raw) as {
          protocol?: string;
          event?: string;
          data?: { unreadCount?: number };
        };

        if (envelope?.protocol !== 'seagull.ws.v1') {
          return;
        }
        if (envelope?.event !== 'message-center.message.created') {
          return;
        }

        if (typeof envelope?.data?.unreadCount === 'number') {
          setUnreadCount(envelope.data.unreadCount);
        } else {
          void refreshUnreadCount();
        }

        if (isMessageDrawerOpen) {
          void loadUnreadMessages();
        }
      } catch {
        // ignore invalid websocket payload
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser?.id, isMessageDrawerOpen]);

  useEffect(() => {
    if (isMessageDrawerOpen) {
      void loadUnreadMessages();
    }
  }, [isMessageDrawerOpen]);

  const toggleMessageDrawer = () => {
    setIsMessageDrawerOpen((prev) => {
      const next = !prev;
      if (next) {
        void loadUnreadMessages();
      }
      return next;
    });
  };

  const openMessageCenterPage = () => {
    setIsMessageDrawerOpen(false);
    navigate('/message-center');
  };

  const handleMarkRecentMessageRead = async (messageId: string) => {
    try {
      await messageCenterService.markAsRead(messageId);
      setUnreadMessages((prev) => prev.filter((item) => item.messageId !== messageId));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      await loadUnreadMessages();
    } catch {
      // ignore
    }
  };

  const handleMarkAllUnreadMessagesRead = async () => {
    try {
      await messageCenterService.markAllAsRead();
      setUnreadMessages([]);
      setUnreadCount(0);
      await loadUnreadMessages();
    } catch {
      // ignore
    }
  };

  const openRecentMessage = async (item: MessageCenterItem) => {
    if (!item.isRead) {
      await handleMarkRecentMessageRead(item.messageId);
    }

    setIsMessageDrawerOpen(false);
    navigate(`/message-center?messageId=${encodeURIComponent(item.messageId)}`);
  };

  const requiresAssistantBinding =
    !!currentUser &&
    currentEmployee?.type === EmployeeType.HUMAN &&
    !currentEmployee?.exclusiveAssistantAgentId &&
    !currentEmployee?.aiProxyAgentId &&
    !assistantBindingSkipped;

  // 强制绑定：requireMfa=true 且当前用户 mfaEnabled 非 true 时阻塞，绑定后才可进入系统。
  const requiresMfaBinding = !!currentUser && requireMfa === true && currentUser.mfaEnabled !== true;

  useEffect(() => {
    if (!requiresMfaBinding || mfaSetup) {
      return;
    }
    setMfaBindingLoading(true);
    setMfaBindingError('');
    authService
      .generateMfa()
      .then((result) => setMfaSetup(result))
      .catch((error: any) => {
        setMfaBindingError(error?.response?.data?.message || '生成二维码失败，请稍后重试');
      })
      .finally(() => setMfaBindingLoading(false));
  }, [requiresMfaBinding, mfaSetup]);

  const handleMfaBindingConfirm = async () => {
    if (!/^\d{6}$/.test(mfaConfirmCode.trim())) {
      setMfaBindingError('请输入 6 位验证码');
      return;
    }
    setMfaBindingError('');
    setMfaBindingLoading(true);
    try {
      await authService.confirmMfa(mfaConfirmCode.trim());
      setCurrentUser((prev: any) => (prev ? { ...prev, mfaEnabled: true } : prev));
      setMfaSetup(null);
      setMfaConfirmCode('');
    } catch (error: any) {
      setMfaBindingError(error?.response?.data?.message || '绑定失败，请重试');
    } finally {
      setMfaBindingLoading(false);
    }
  };

  const handleMfaBindingLogout = () => {
    setMfaSetup(null);
    setMfaConfirmCode('');
    handleLogout();
  };

  const handleCreateAssistant = async () => {
    if (!currentUser?.id || creatingAssistant) {
      return;
    }

    setAssistantError('');
    setCreatingAssistant(true);

    try {
      const employee = await employeeService.createAndBindExclusiveAssistant(currentUser.id);
      setCurrentEmployee(employee);
      setAssistantBindingSkipped(false);
      sessionStorage.removeItem(ASSISTANT_BINDING_SKIP_KEY);
    } catch (error: any) {
      const backendMessage = error?.response?.data?.message;
      setAssistantError(
        typeof backendMessage === 'string' && backendMessage
          ? backendMessage
          : '创建专属助理失败，请稍后重试。',
      );
    } finally {
      setCreatingAssistant(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(ASSISTANT_BINDING_SKIP_KEY);
    authService.logout();
    setCurrentUser(null);
    navigate('/login');
  };

  const handleSkipAssistantBinding = () => {
    if (!currentUser?.id) {
      return;
    }

    setAssistantError('');
    setAssistantBindingSkipped(true);
    sessionStorage.setItem(ASSISTANT_BINDING_SKIP_KEY, currentUser.id);
  };

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyToken = async () => {
    const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || '';
    if (!token) {
      toast.error('当前无可复制 Token');
      return;
    }

    const copied = await copyText(token);
    if (copied) toast.success('Token 已复制');
    else toast.error('复制失败，请手动复制');
    setIsUserMenuOpen(false);
  };

  const handleGenerateFeishuBindToken = async () => {
    if (generatingFeishuBindToken) {
      return;
    }

    setGeneratingFeishuBindToken(true);
    try {
      const result = await authService.generateFeishuBindToken();
      setFeishuBindCommand(result.command || `/bind token:${result.token}`);
      setFeishuBindExpiresIn(Math.max(0, Number(result.expiresIn || 0)));
      setIsFeishuBindDialogOpen(true);
      setIsUserMenuOpen(false);
    } catch (error: any) {
      const backendMessage = error?.response?.data?.message;
      const message = Array.isArray(backendMessage) ? backendMessage[0] : backendMessage;
      toast.error(typeof message === 'string' && message ? message : '生成绑定 token 失败，请稍后重试');
    } finally {
      setGeneratingFeishuBindToken(false);
    }
  };

  const openChangePasswordDialog = () => {
    setChangePasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
    setChangePasswordError('');
    setChangePasswordSuccess(false);
    setIsChangePasswordOpen(true);
    setIsUserMenuOpen(false);
  };

  const handleChangePassword = async () => {
    const { oldPassword, newPassword, confirmPassword } = changePasswordForm;

    if (!oldPassword) {
      setChangePasswordError('请输入原密码');
      return;
    }
    if (!newPassword) {
      setChangePasswordError('请输入新密码');
      return;
    }
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      setChangePasswordError(strengthError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setChangePasswordError('两次输入的新密码不一致');
      return;
    }

    setChangePasswordError('');
    setChangePasswordLoading(true);

    try {
      await authService.changePassword(oldPassword, newPassword);
      setChangePasswordSuccess(true);
    } catch (error: any) {
      const backendMessage = error?.response?.data?.message;
      const message = Array.isArray(backendMessage) ? backendMessage[0] : backendMessage;
      setChangePasswordError(typeof message === 'string' && message ? message : '修改密码失败，请稍后重试');
    } finally {
      setChangePasswordLoading(false);
    }
  };

  const isItemActive = (href?: string) => {
    if (!href) {
      return false;
    }

    return (
    href === '/'
      ? location.pathname === '/'
      : href === '/ei'
        ? location.pathname === '/ei'
        : location.pathname.startsWith(href)
    );
  };

  const [expandedSectionState, setExpandedSectionState] = useState<Record<string, boolean>>(
    () =>
      groupedNavigation.reduce<Record<string, boolean>>((acc, section) => {
        acc[section.name] = false;
        return acc;
      }, {}),
  );

  useEffect(() => {
    const pathname = location.pathname;
    const activeSection = groupedNavigation.find((section) =>
      section.items.some((item) =>
        !item.href
          ? false
          : item.href === '/'
          ? pathname === '/'
          : item.href === '/ei'
            ? pathname === '/ei'
            : pathname.startsWith(item.href),
      ),
    );
    if (!activeSection) {
      return;
    }

    setExpandedSectionState((prev) => {
      if (prev[activeSection.name]) {
        return prev;
      }
      return {
        ...prev,
        [activeSection.name]: true,
      };
    });
  }, [location.pathname]);

  const toggleSectionExpanded = (sectionName: string) => {
    setExpandedSectionState((prev) => ({
      ...prev,
      [sectionName]: !prev[sectionName],
    }));
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* 首次登录设置密码（阻塞式，接受邀请 = 设置密码） */}
      {currentUser && currentUser.passwordSet === false && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-card border border-border p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-foreground">设置密码</h3>
            <p className="mt-1 text-sm text-muted-foreground">为完成账号开通，请先设置登录密码。</p>
            <form onSubmit={handleInitialPasswordSubmit} className="mt-4 space-y-4">
              {initialPasswordError && (
                <div className="rounded-lg bg-destructive/10 border border-destructive/30 text-destructive px-3 py-2 text-sm">
                  {initialPasswordError}
                </div>
              )}
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-foreground">新密码</span>
                <input
                  type="password"
                  value={initialPasswordForm.password}
                  onChange={(e) => setInitialPasswordForm({ ...initialPasswordForm, password: e.target.value })}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="至少 8 位，含大小写字母和数字"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <div className="mt-1 text-right">
                  <GeneratePasswordButton
                    onGenerate={(pwd) => setInitialPasswordForm({ password: pwd, confirmPassword: pwd })}
                  />
                </div>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-foreground">确认密码</span>
                <input
                  type="password"
                  value={initialPasswordForm.confirmPassword}
                  onChange={(e) => setInitialPasswordForm({ ...initialPasswordForm, confirmPassword: e.target.value })}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="再次输入"
                  required
                  autoComplete="new-password"
                />
              </label>
              <button
                type="submit"
                disabled={initialPasswordLoading}
                className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50"
              >
                {initialPasswordLoading ? '设置中…' : '设置密码'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 强制绑定二次验证（阻塞式，不可跳过） */}
      {requiresMfaBinding && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-gray-200 p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">必须绑定二次验证</h3>
            <p className="mt-1 text-sm text-gray-600">
              管理员已开启「必须二次验证」。请使用 Google Authenticator 扫描二维码完成绑定后进入系统。
            </p>

            {mfaBindingError && (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {mfaBindingError}
              </div>
            )}

            <div className="mt-4 flex flex-col items-center gap-3">
              {mfaBindingLoading && !mfaSetup ? (
                <p className="text-sm text-gray-400">正在生成二维码...</p>
              ) : mfaSetup?.otpauthUrl ? (
                <div className="rounded-lg border border-gray-200 bg-white p-3">
                  <QRCodeSVG value={mfaSetup.otpauthUrl} size={180} />
                </div>
              ) : (
                <p className="text-sm text-gray-400">二维码生成失败，请刷新重试</p>
              )}

              {mfaSetup?.secret && (
                <div className="w-full">
                  <p className="text-xs text-gray-500 mb-1">手动输入密钥（可选）</p>
                  <code className="block w-full truncate rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
                    {mfaSetup.secret}
                  </code>
                </div>
              )}
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">6 位验证码</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={mfaConfirmCode}
                onChange={(e) => setMfaConfirmCode(e.target.value.replace(/\D/g, ''))}
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-center text-lg tracking-[0.4em] font-mono text-gray-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="••••••"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleMfaBindingLogout}
                className="px-4 py-2 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                退出登录
              </button>
              <button
                type="button"
                onClick={handleMfaBindingConfirm}
                disabled={mfaBindingLoading}
                className="px-4 py-2 text-sm rounded-md bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {mfaBindingLoading ? '绑定中...' : '确认绑定'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 侧边栏 */}
      <div
        className={`fixed inset-y-0 left-0 z-50 bg-white shadow-lg transition-all duration-200 ${
          isSidebarExpanded ? 'w-64' : 'w-16'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div
            className={`flex items-center justify-between h-[56px] min-h-[56px] max-h-[56px] border-b border-gray-200 ${
              isSidebarExpanded ? 'px-4' : 'px-2'
            }`}
          >
            <h1 className="text-xl font-bold text-gray-900">
              {isSidebarExpanded ? 'Seagull' : 'Se'}
            </h1>
            <button
              type="button"
              onClick={() => setIsSidebarExpanded((prev) => !prev)}
              className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
              title={isSidebarExpanded ? '收起侧边栏' : '展开侧边栏'}
            >
              {isSidebarExpanded ? (
                <ChevronLeftIcon className="h-5 w-5" />
              ) : (
                <ChevronRightIcon className="h-5 w-5" />
              )}
            </button>
          </div>

          {/* 导航菜单 */}
          <nav className={`flex-1 py-4 ${isSidebarExpanded ? 'px-2' : 'px-1'} space-y-4`}>
            <div className="space-y-1">
              {topLevelNavigation.map((item) => {
                const isActive = isItemActive(item.href);

                const className = `group flex items-center py-2 text-sm font-medium rounded-md transition-colors ${
                  isSidebarExpanded ? 'px-2' : 'px-2 justify-center'
                } ${
                  isActive
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`;

                const iconClass = `${isSidebarExpanded ? 'mr-3' : ''} h-5 w-5 ${
                  isActive ? 'text-primary-500' : 'text-gray-400 group-hover:text-gray-500'
                }`;

                return (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={className}
                    title={!isSidebarExpanded ? item.name : undefined}
                  >
                    <item.icon className={iconClass} aria-hidden="true" />
                    {isSidebarExpanded && item.name}
                  </Link>
                );
              })}
            </div>

            {groupedNavigation.map((section) => {
              const isSectionActive = section.items.some((item) => isItemActive(item.href));
              const isSectionExpanded = expandedSectionState[section.name] ?? false;

              return (
                <div key={section.name} className="space-y-2">
                  {isSidebarExpanded && (
                    <button
                      type="button"
                      onClick={() => toggleSectionExpanded(section.name)}
                      className={`flex items-center px-2 text-xs font-semibold uppercase tracking-wide ${
                        isSectionActive ? 'text-primary-600' : 'text-gray-400'
                      } w-full rounded-md py-1.5 hover:bg-gray-50 transition-colors`}
                    >
                      <section.icon className="mr-2 h-4 w-4" />
                      <span className="flex-1 text-left">{section.name}</span>
                      {isSectionExpanded ? (
                        <ChevronDownIcon className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRightIcon className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {(!isSidebarExpanded || isSectionExpanded) && (
                    <div className={`space-y-1 ${isSidebarExpanded ? 'pl-2' : ''}`}>
                      {section.items
                        .filter((item) => item.href !== '/system-settings' || isAdminUser(currentUser))
                        .map((item) => {
                        const isActive = isItemActive(item.href);

                        const className = `group flex items-center py-2 text-sm font-medium rounded-md transition-colors ${
                          isSidebarExpanded ? 'px-2' : 'px-2 justify-center'
                        } ${
                          isActive
                            ? 'bg-primary-100 text-primary-700'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                        }`;

                        const iconClass = `${isSidebarExpanded ? 'mr-3' : ''} h-5 w-5 ${
                          isActive ? 'text-primary-500' : 'text-gray-400 group-hover:text-gray-500'
                        }`;

                        return (
                          <Link
                            key={`${section.name}-${item.name}`}
                            to={item.href || '/'}
                            className={className}
                            title={!isSidebarExpanded ? item.name : undefined}
                          >
                            <item.icon className={iconClass} aria-hidden="true" />
                            {isSidebarExpanded && item.name}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* 底部信息 */}
          <div className="h-[56px] min-h-[56px] max-h-[56px] border-t border-gray-200 flex items-center px-2">
            {isSidebarExpanded ? (
              <div className="text-xs text-gray-500">
                <p>© 2026 Seagull</p>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* 主内容区域 */}
      <div className={`transition-all duration-200 ${isSidebarExpanded ? 'pl-64' : 'pl-16'}`}>
        <header className="sticky top-0 z-40 bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={toggleMessageDrawer}
              className="relative inline-flex items-center justify-center h-9 w-9 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
              title="消息中心"
            >
              <BellIcon className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] leading-[18px]">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <SeedUpgradeNotice isAdmin={isAdminUser(currentUser)} />

            {currentUser && (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2 pl-2 border-l border-gray-200"
                >
                  <div className="w-8 h-8 rounded-full bg-primary-500 flex items-center justify-center text-white text-sm font-medium">
                    {(currentUser.name || currentUser.email || '?').substring(0, 1).toUpperCase()}
                  </div>
                  <span className="text-sm text-gray-700 hidden sm:inline">{currentUser.name || currentUser.email}</span>
                </button>
                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-md shadow-lg p-1 z-20">
                    <div className="px-3 py-2 text-xs text-gray-500 border-b border-gray-100">{currentUser.email}</div>
                    <button
                      type="button"
                      onClick={handleCopyToken}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded"
                    >
                      复制 Token
                    </button>
                    <button
                      type="button"
                      onClick={openChangePasswordDialog}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded"
                    >
                      修改密码
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        navigate('/profile');
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded"
                    >
                      个人中心
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateFeishuBindToken}
                      disabled={generatingFeishuBindToken}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded disabled:opacity-50"
                    >
                      {generatingFeishuBindToken ? '生成中...' : '绑定飞书'}
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded"
                    >
                      退出登录
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>

      {isMessageDrawerOpen && (
        <div className="fixed inset-0 z-[65]">
          <div className="absolute inset-0 bg-black/30" onClick={() => setIsMessageDrawerOpen(false)} />
            <div className="absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-xl border-l border-gray-200 flex flex-col">
              <div className="px-4 h-14 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-900">消息中心</h2>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleMarkAllUnreadMessagesRead}
                    disabled={unreadCount === 0}
                    className="text-xs text-gray-600 hover:text-gray-800 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    全部已读
                  </button>
                  <button
                    type="button"
                    onClick={openMessageCenterPage}
                    className="text-xs text-primary-600 hover:text-primary-700"
                  >
                    查看全部
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {loadingUnreadMessages ? (
                  <div className="p-4 text-sm text-gray-500">加载中...</div>
                ) : unreadMessages.length === 0 ? (
                  <div className="p-6 text-sm text-gray-400">暂无未读消息</div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {unreadMessages.map((item) => (
                      <div key={item.messageId} className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                          <button
                            type="button"
                            onClick={() => openRecentMessage(item)}
                            className="text-sm font-medium text-left text-gray-900 hover:text-primary-700"
                          >
                            {item.title}
                          </button>
                          <p className="mt-1 text-xs text-gray-600">{item.content}</p>
                          <p className="mt-1 text-[11px] text-gray-400">{new Date(item.createdAt).toLocaleString()}</p>
                        </div>
                        {!item.isRead && (
                            <button
                              type="button"
                              onClick={() => handleMarkRecentMessageRead(item.messageId)}
                              className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-gray-800"
                            >
                              <EnvelopeOpenIcon className="h-3.5 w-3.5" />
                              标记已读
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {isFeishuBindDialogOpen && (
        <div className="fixed inset-0 z-[66] bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-lg border border-gray-200 bg-white shadow-xl p-5">
            <h3 className="text-base font-semibold text-gray-900">绑定飞书</h3>
            <p className="mt-2 text-sm text-gray-600">请在飞书中 @Bot 并发送以下内容完成绑定。</p>
            <div className="mt-4 rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
              <p className="text-xs text-gray-500">可复制命令</p>
              <p className="mt-1 break-all font-mono text-sm text-gray-900">{feishuBindCommand}</p>
              <p className="mt-2 text-xs text-gray-500">
                {feishuBindExpiresIn > 0
                  ? `该命令约 ${Math.ceil(feishuBindExpiresIn / 60)} 分钟内有效，且仅可使用一次。`
                  : '该命令为一次性令牌，请尽快使用。'}
              </p>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsFeishuBindDialogOpen(false)}
                className="px-3 py-1.5 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={async () => {
                  const copied = await copyText(feishuBindCommand);
                  if (copied) toast.success('绑定命令已复制');
                  else toast.error('复制失败，请手动复制');
                }}
                className="px-3 py-1.5 text-sm rounded-md bg-primary-600 text-white hover:bg-primary-700"
              >
                复制命令
              </button>
            </div>
          </div>
        </div>
      )}

      {isChangePasswordOpen && (
        <div className="fixed inset-0 z-[66] bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white shadow-xl p-5">
            <h3 className="text-base font-semibold text-gray-900">修改密码</h3>

            {changePasswordSuccess ? (
              <div className="mt-4">
                <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                  密码修改成功
                </div>
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsChangePasswordOpen(false)}
                    className="px-3 py-1.5 text-sm rounded-md bg-primary-600 text-white hover:bg-primary-700"
                  >
                    关闭
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {changePasswordError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {changePasswordError}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">原密码</label>
                  <input
                    type="password"
                    value={changePasswordForm.oldPassword}
                    onChange={(e) => setChangePasswordForm((prev) => ({ ...prev, oldPassword: e.target.value }))}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-primary-500 focus:border-primary-500"
                    placeholder="请输入原密码"
                    autoComplete="current-password"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">新密码</label>
                  <input
                    type="password"
                    value={changePasswordForm.newPassword}
                    onChange={(e) => setChangePasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-primary-500 focus:border-primary-500"
                    placeholder="至少 8 位，含大小写字母和数字"
                    autoComplete="new-password"
                  />
                  <div className="mt-1 text-right">
                    <GeneratePasswordButton
                      onGenerate={(pwd) => setChangePasswordForm((prev) => ({ ...prev, newPassword: pwd, confirmPassword: pwd }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">确认新密码</label>
                  <input
                    type="password"
                    value={changePasswordForm.confirmPassword}
                    onChange={(e) => setChangePasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-primary-500 focus:border-primary-500"
                    placeholder="再次输入新密码"
                    autoComplete="new-password"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsChangePasswordOpen(false)}
                    className="px-3 py-1.5 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleChangePassword}
                    disabled={changePasswordLoading}
                    className="px-3 py-1.5 text-sm rounded-md bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
                  >
                    {changePasswordLoading ? '提交中...' : '确认修改'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {requiresAssistantBinding && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-gray-200 p-6">
            <h2 className="text-xl font-semibold text-gray-900">建议先创建专属助理</h2>
            <p className="mt-2 text-sm text-gray-600">
              检测到您尚未绑定专属助理。您可以现在创建并绑定，或先跳过，后续再到人力资源页面完成绑定。
            </p>

            {assistantError && (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {assistantError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={handleSkipAssistantBinding}
                className="px-4 py-2 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                跳过
              </button>
              <button
                onClick={handleLogout}
                className="px-4 py-2 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                退出登录
              </button>
              <button
                onClick={handleCreateAssistant}
                disabled={creatingAssistant || checkingAssistant}
                className="px-4 py-2 text-sm rounded-md bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {creatingAssistant ? '创建中...' : '创建专属助理'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Layout;
